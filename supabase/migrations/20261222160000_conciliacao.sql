-- =====================================================================
-- Etapa 7d: conciliação dos boletos pagos e fila de revisão (CLAUDE.md 9.4)
--   1. vínculo aprendido (sacado já confirmado antes) → atleta(s)
--   2. separa "RESPONSÁVEL / ATLETA", irmãos por " E "
--   3. compara o nome da atleta (sem acento, abreviações, cortes, erros de digitação)
--   4. confirma pelo primeiro nome da pessoa responsável
--   5. confere o valor com a mensalidade (soma, no caso de irmãos)
--   6. mês = vencimento do boleto
-- Alta confiança: baixa automática. Média: fila com sugestão. Baixa: fila sem sugestão.
-- =====================================================================

-- limiares (configuráveis pelo admin)
insert into public.configuracoes (chave, valor, descricao) values
  ('conciliacao_limiar_alto',  '0.85', 'A partir desta confiança, a baixa é automática'),
  ('conciliacao_limiar_medio', '0.60', 'A partir desta confiança, vai para a fila com sugestão')
on conflict (chave) do nothing;

-- um boleto conciliado, desfeito e conciliado de novo tem dois pagamentos (um desfeito)
alter table public.pagamentos drop constraint if exists pagamentos_boleto_id_key;
create unique index if not exists pagamentos_boleto_ativo_idx on public.pagamentos (boleto_id) where boleto_id is not null and desfeito_em is null;

-- boleto que alguém já revisou à mão não volta a ser baixado automaticamente
alter table public.boletos add column if not exists revisao_manual boolean not null default false;

-- ---------------------------------------------------------------------
-- Semelhança entre o nome escrito no boleto e o nome cadastrado (0 a 1).
-- Primeiro nome precisa bater (aceita erro de digitação). Os demais pedaços
-- do boleto são procurados em ordem no cadastro: igual, inicial ("S", "M."),
-- corte ("MALLMAN" → "MALLMANN") ou parecido. Nomes do meio podem faltar.
-- ---------------------------------------------------------------------
create or replace function public.pontuar_nome(p_boleto text, p_cadastro text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  a text[] := array_remove(string_to_array(btrim(regexp_replace(coalesce(p_boleto, ''), '[^A-Z ]', ' ', 'g')), ' '), '');
  n text[] := array_remove(string_to_array(coalesce(p_cadastro, ''), ' '), '');
  pos int := 2;
  k int;
  t text;
  contados int := 0;
  acertos int := 0;
begin
  if coalesce(array_length(a, 1), 0) = 0 or coalesce(array_length(n, 1), 0) = 0 then return 0; end if;
  if not (a[1] = n[1] or (length(a[1]) >= 4 and extensions.similarity(a[1], n[1]) >= 0.45)) then return 0; end if;
  for i in 2 .. array_length(a, 1) loop
    t := a[i];
    continue when t in ('DE', 'DA', 'DO', 'DOS', 'DAS');
    contados := contados + 1;
    for k in pos .. coalesce(array_length(n, 1), 0) loop
      if n[k] = t
         or (length(t) <= 2 and left(n[k], length(t)) = t)
         or (length(t) >= 3 and left(n[k], length(t)) = t)
         or (length(t) >= 4 and extensions.similarity(t, n[k]) >= 0.5) then
        acertos := acertos + 1;
        pos := k + 1;
        exit;
      end if;
    end loop;
  end loop;
  if contados = 0 then return 0.55; end if; -- só o primeiro nome
  return round(0.55 + 0.45 * acertos / contados, 3);
end;
$$;

-- ---------------------------------------------------------------------
-- "PAULO / ISADORA E HELENA WEBER" → responsável PAULO; atletas ISADORA WEBER e HELENA WEBER
-- Separador: primeira "/" ou " - ". Sem separador: o texto todo é a atleta.
-- ---------------------------------------------------------------------
create or replace function public.separar_sacado(p_sacado text, out responsavel text, out atletas text[])
language plpgsql
immutable
set search_path = ''
as $$
declare
  s text := public.normalizar(p_sacado);
  resto text;
  partes text[];
  sobrenome text;
  i int;
begin
  if position('/' in s) > 0 then
    responsavel := btrim(split_part(s, '/', 1));
    resto := btrim(substr(s, position('/' in s) + 1));
  elsif s ~ ' - ' then
    responsavel := btrim(substring(s from '^(.*?) - '));
    resto := btrim(substring(s from ' - (.*)$'));
  else
    responsavel := null;
    resto := s;
  end if;
  resto := btrim(regexp_replace(resto, '[^A-Z. ]', ' ', 'g'));
  partes := regexp_split_to_array(resto, '\s+E\s+');
  -- "LARA E ENZO DIEHL": o sobrenome do último vale para os anteriores que vieram só com o primeiro nome
  sobrenome := btrim(substr(partes[array_length(partes, 1)], position(' ' in partes[array_length(partes, 1)] || ' ')));
  for i in 1 .. array_length(partes, 1) loop
    partes[i] := btrim(regexp_replace(partes[i], '\s+', ' ', 'g'));
    if i < array_length(partes, 1) and position(' ' in partes[i]) = 0 and sobrenome <> '' then
      partes[i] := partes[i] || ' ' || sobrenome;
    end if;
  end loop;
  atletas := array_remove(partes, '');
  if responsavel = '' then responsavel := null; end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Grava o pagamento de um boleto, distribuído entre cobranças (uso interno)
-- p_alocacoes: [{"cobranca_id": "...", "valor": 135.00}, ...]
-- ---------------------------------------------------------------------
create or replace function public.pagar_com_boleto(p_boleto uuid, p_alocacoes jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_b public.boletos;
  v_pago numeric;
  v_soma numeric;
  v_qtd int;
  v_pag uuid;
begin
  if not public.eh_admin_ou_financeiro() then
    raise exception 'Só a administração e o financeiro podem conciliar boletos.' using errcode = '42501';
  end if;
  select * into v_b from public.boletos where id = p_boleto for update;
  if not found or v_b.classificacao <> 'pago' then
    raise exception 'Só boletos pagos podem dar baixa em mensalidades.' using errcode = 'P0001';
  end if;
  v_pago := coalesce(nullif(v_b.valor_cobrado, 0), v_b.valor);
  select count(*), coalesce(sum((x ->> 'valor')::numeric), 0) into v_qtd, v_soma from jsonb_array_elements(p_alocacoes) x;
  if v_qtd = 0 then
    raise exception 'Escolha pelo menos uma mensalidade.' using errcode = 'P0001';
  end if;
  if abs(v_soma - v_pago) > 0.009 then
    raise exception 'A soma distribuída (R$ %) precisa ser igual ao valor pago no boleto (R$ %).',
      replace(to_char(v_soma, 'FM999990.00'), '.', ','), replace(to_char(v_pago, 'FM999990.00'), '.', ',') using errcode = 'P0001';
  end if;
  if (select count(*) from public.cobrancas c join jsonb_array_elements(p_alocacoes) x on c.id = (x ->> 'cobranca_id')::uuid
      where c.situacao = 'em_aberto') <> v_qtd then
    raise exception 'Alguma mensalidade escolhida não está em aberto (pode ter sido paga por Pix ou isenta). Recarregue a página.' using errcode = 'P0001';
  end if;

  insert into public.pagamentos (origem, forma, valor, data_pagamento, boleto_id, observacao)
  values ('boleto', 'boleto', v_pago, v_b.data_liquidacao, v_b.id, 'Boleto ' || v_b.nosso_numero)
  returning id into v_pag;
  insert into public.pagamento_cobrancas (pagamento_id, cobranca_id, valor_alocado)
  select v_pag, (x ->> 'cobranca_id')::uuid, (x ->> 'valor')::numeric from jsonb_array_elements(p_alocacoes) x;
  update public.cobrancas set situacao = 'paga'
  where id in (select (x ->> 'cobranca_id')::uuid from jsonb_array_elements(p_alocacoes) x);
  return v_pag;
end;
$$;

-- ---------------------------------------------------------------------
-- Conciliação automática de todos os boletos pagos "a conferir"
-- ---------------------------------------------------------------------
create or replace function public.conciliar_boletos()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_alto numeric := coalesce((select (valor #>> '{}')::numeric from public.configuracoes where chave = 'conciliacao_limiar_alto'), 0.85);
  v_medio numeric := coalesce((select (valor #>> '{}')::numeric from public.configuracoes where chave = 'conciliacao_limiar_medio'), 0.60);
  b record;
  v_sep record;
  v_comp date;
  v_nome text;
  v_atletas uuid[];
  v_pontos numeric[];
  v_ambiguo boolean;
  v_origem text;
  v_melhor_id uuid;
  v_melhor_pontos numeric;
  v_cand record;
  v_segundo numeric;
  v_resp_primeiro text;
  v_esperado numeric;
  v_qtd_cob int;
  v_abertas int;
  v_valor_ok boolean;
  v_conf numeric;
  v_motivo text;
  v_aloc jsonb;
  v_sugestao jsonb;
  v_auto int := 0;
  v_fila int := 0;
  v_sem int := 0;
begin
  if not public.eh_admin_ou_financeiro() then
    raise exception 'Só a administração e o financeiro podem conciliar boletos.' using errcode = '42501';
  end if;

  for b in
    select * from public.boletos where conciliacao = 'a_conferir' and classificacao = 'pago' order by vencimento, sacado
  loop
    v_comp := date_trunc('month', b.vencimento)::date;
    v_atletas := '{}';
    v_pontos := '{}';
    v_ambiguo := false;
    v_motivo := null;

    -- 1. vínculo aprendido
    select array_agg(va.atleta_id) into v_atletas
    from public.vinculos_sacado v join public.vinculo_sacado_atletas va on va.vinculo_id = v.id
    where v.sacado_normalizado = b.sacado_normalizado;
    if coalesce(array_length(v_atletas, 1), 0) > 0 then
      v_origem := 'vinculo';
      v_pontos := array_fill(1.0::numeric, array[array_length(v_atletas, 1)]);
    else
      v_atletas := '{}';
      v_origem := 'nome';
      v_sep := public.separar_sacado(b.sacado);
      v_resp_primeiro := split_part(coalesce(v_sep.responsavel, ''), ' ', 1);
      -- 2 a 4: para cada nome no boleto, a atleta mais parecida (com a confirmação pela pessoa responsável)
      foreach v_nome in array v_sep.atletas loop
        -- candidatas: nome parecido (75%) + primeiro nome da pessoa responsável confere (25%)
        v_melhor_id := null;
        v_melhor_pontos := null;
        v_segundo := null;
        for v_cand in
          select a.id, a.nome_normalizado,
                 public.pontuar_nome(v_nome, a.nome_normalizado) as nome_pontos,
                 public.pontuar_nome(v_nome, a.nome_normalizado) * 0.75
                 + case
                     when v_resp_primeiro = '' then 0.10
                     when exists (
                       select 1 from public.atleta_responsaveis ar join public.responsaveis r on r.id = ar.responsavel_id
                       where ar.atleta_id = a.id
                         and (split_part(r.nome_normalizado, ' ', 1) = v_resp_primeiro
                              or extensions.similarity(split_part(r.nome_normalizado, ' ', 1), v_resp_primeiro) >= 0.5)
                     ) then 0.25
                     else 0
                   end as pontos
          from public.atletas a
          where split_part(a.nome_normalizado, ' ', 1) = split_part(v_nome, ' ', 1)
             or extensions.similarity(split_part(a.nome_normalizado, ' ', 1), split_part(v_nome, ' ', 1)) >= 0.45
          order by 4 desc, a.nome
          limit 2
        loop
          continue when v_cand.nome_pontos = 0;
          if v_melhor_id is null then v_melhor_id := v_cand.id; v_melhor_pontos := v_cand.pontos; else v_segundo := v_cand.pontos; end if;
        end loop;
        if v_melhor_id is null then
          v_motivo := coalesce(v_motivo || '; ', '') || format('nenhuma atleta parecida com "%s"', v_nome);
          continue;
        end if;
        if v_segundo is not null and v_segundo >= v_melhor_pontos - 0.05 then
          v_ambiguo := true;
          v_motivo := coalesce(v_motivo || '; ', '') || format('"%s" é parecido com mais de uma atleta', v_nome);
        end if;
        if not v_melhor_id = any (v_atletas) then
          v_atletas := v_atletas || v_melhor_id;
          v_pontos := v_pontos || v_melhor_pontos;
        end if;
      end loop;
    end if;

    if coalesce(array_length(v_atletas, 1), 0) = 0 then
      update public.boletos
      set confianca = 0, sugestao = jsonb_build_object('atletas', '[]'::jsonb, 'preselecionar', false),
          motivo = coalesce(v_motivo, 'Não foi possível identificar a atleta pelo sacado')
      where id = b.id;
      v_sem := v_sem + 1;
      continue;
    end if;

    -- 5 e 6: mensalidades do mês do vencimento e valor
    select count(*), count(*) filter (where c.situacao = 'em_aberto'), coalesce(sum(c.valor_esperado), 0)
    into v_qtd_cob, v_abertas, v_esperado
    from public.cobrancas c where c.atleta_id = any (v_atletas) and c.competencia = v_comp;
    v_valor_ok := v_qtd_cob = array_length(v_atletas, 1)
                  and (abs(b.valor - v_esperado) < 0.01 or abs(coalesce(b.valor_cobrado, 0) - v_esperado) < 0.01);

    v_conf := round(0.7 * (select avg(x) from unnest(v_pontos) x) + 0.3 * (case when v_valor_ok then 1 else 0 end), 3);
    if v_origem = 'vinculo' then v_conf := round(0.7 + 0.3 * (case when v_valor_ok then 1 else 0 end), 3); end if;

    if v_qtd_cob < array_length(v_atletas, 1) then
      v_motivo := coalesce(v_motivo || '; ', '') || (
        select string_agg(format('%s não tem cobrança de %s (%s)', a.nome, to_char(v_comp, 'MM/YYYY'),
                 case when m.situacao is null then 'sem matrícula na temporada'
                      when m.situacao <> 'ativa' then 'matrícula ' || m.situacao::text
                      else 'cobranças do mês ainda não geradas' end), '; ' order by a.nome)
        from public.atletas a
        left join public.matriculas m on m.atleta_id = a.id and m.temporada = extract(year from v_comp)::int
        where a.id = any (v_atletas)
          and not exists (select 1 from public.cobrancas c where c.atleta_id = a.id and c.competencia = v_comp));
    elsif v_abertas < v_qtd_cob then
      v_motivo := coalesce(v_motivo || '; ', '') || format('a mensalidade de %s já está paga, isenta ou cancelada (pagamento em dobro?)', to_char(v_comp, 'MM/YYYY'));
    elsif not v_valor_ok then
      v_motivo := coalesce(v_motivo || '; ', '') || format('valor pago (R$ %s) diferente da mensalidade (R$ %s)',
        replace(to_char(coalesce(nullif(b.valor_cobrado, 0), b.valor), 'FM999990.00'), '.', ','), replace(to_char(v_esperado, 'FM999990.00'), '.', ','));
      -- mesmo valor diferente já confirmado antes para este sacado: provavelmente desconto combinado
      if exists (select 1 from public.boletos o where o.sacado_normalizado = b.sacado_normalizado and o.id <> b.id
                 and o.conciliacao in ('confirmada', 'automatica') and o.valor = b.valor) then
        v_motivo := v_motivo || '. Este sacado já pagou este mesmo valor antes: se é desconto combinado, registre-o na ficha da atleta e as próximas cobranças virão com o valor certo';
      end if;
    end if;
    if v_conf < v_alto and v_motivo is null then
      v_motivo := 'nome no boleto incompleto ou diferente do cadastro';
    end if;

    -- distribuição sugerida: cada mensalidade com o seu valor; juros ou diferença ficam na última
    select jsonb_agg(jsonb_build_object('cobranca_id', c.id, 'valor', c.valor_esperado) order by c.competencia, a.nome)
    into v_aloc
    from public.cobrancas c join public.atletas a on a.id = c.atleta_id
    where c.atleta_id = any (v_atletas) and c.competencia = v_comp and c.situacao = 'em_aberto';
    if v_aloc is not null then
      v_aloc := jsonb_set(v_aloc, array[(jsonb_array_length(v_aloc) - 1)::text, 'valor'],
        to_jsonb(coalesce(nullif(b.valor_cobrado, 0), b.valor) - (v_esperado - (v_aloc -> -1 ->> 'valor')::numeric)));
    end if;

    v_sugestao := jsonb_build_object(
      'atletas', (select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome)) from public.atletas a where a.id = any (v_atletas)),
      'alocacoes', coalesce(v_aloc, '[]'::jsonb),
      'competencia', v_comp,
      'origem', v_origem,
      'preselecionar', v_conf >= v_medio
    );

    if v_conf >= v_alto and not v_ambiguo and not b.revisao_manual and v_motivo is null
       and v_abertas = array_length(v_atletas, 1) and v_qtd_cob = v_abertas
       and (v_aloc -> -1 ->> 'valor')::numeric >= 0 then
      perform public.pagar_com_boleto(b.id, v_aloc);
      update public.boletos set conciliacao = 'automatica', confianca = v_conf, sugestao = v_sugestao, motivo = null where id = b.id;
      v_auto := v_auto + 1;
    else
      update public.boletos set confianca = least(v_conf, case when v_ambiguo then v_alto - 0.001 else 1 end),
        sugestao = v_sugestao, motivo = v_motivo
      where id = b.id;
      v_fila := v_fila + 1;
    end if;
  end loop;

  return jsonb_build_object('automaticos', v_auto, 'a_conferir', v_fila, 'sem_sugestao', v_sem);
end;
$$;

-- ---------------------------------------------------------------------
-- Fila de revisão: confirmar (com divisão entre irmãos/meses), não é mensalidade, desfazer
-- ---------------------------------------------------------------------
create or replace function public.confirmar_boleto(p_boleto uuid, p_alocacoes jsonb, p_lembrar boolean default true)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_b public.boletos;
  v_vinculo uuid;
begin
  if not public.eh_admin_ou_financeiro() then
    raise exception 'Só a administração e o financeiro podem conciliar boletos.' using errcode = '42501';
  end if;
  select * into v_b from public.boletos where id = p_boleto for update;
  if not found or v_b.conciliacao <> 'a_conferir' then
    raise exception 'Este boleto já foi resolvido. Recarregue a página.' using errcode = 'P0001';
  end if;
  perform public.pagar_com_boleto(p_boleto, p_alocacoes);
  update public.boletos set conciliacao = 'confirmada', motivo = null, revisao_manual = true where id = p_boleto;

  -- aprende: no próximo relatório, este sacado vai direto para estas atletas
  if p_lembrar then
    insert into public.vinculos_sacado (sacado_normalizado) values (v_b.sacado_normalizado)
    on conflict (sacado_normalizado) do update set confirmado_por = auth.uid(), criado_em = now()
    returning id into v_vinculo;
    delete from public.vinculo_sacado_atletas where vinculo_id = v_vinculo;
    insert into public.vinculo_sacado_atletas (vinculo_id, atleta_id)
    select distinct v_vinculo, c.atleta_id
    from public.cobrancas c join jsonb_array_elements(p_alocacoes) x on c.id = (x ->> 'cobranca_id')::uuid
    where c.atleta_id is not null;
  end if;
end;
$$;

create or replace function public.marcar_nao_mensalidade(p_boleto uuid, p_motivo text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.eh_admin_ou_financeiro() then
    raise exception 'Só a administração e o financeiro podem conciliar boletos.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_motivo, '')) = '' then
    raise exception 'Informe o que é este pagamento (ex.: inscrição em torneio).' using errcode = 'P0001';
  end if;
  update public.boletos set conciliacao = 'nao_mensalidade', motivo = btrim(p_motivo), revisao_manual = true
  where id = p_boleto and conciliacao = 'a_conferir';
  if not found then
    raise exception 'Este boleto já foi resolvido. Recarregue a página.' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.desfazer_conciliacao(p_boleto uuid, p_motivo text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_pag uuid;
begin
  if not public.eh_admin_ou_financeiro() then
    raise exception 'Só a administração e o financeiro podem desfazer conciliações.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_motivo, '')) = '' then
    raise exception 'Informe o motivo (ex.: ligado à atleta errada).' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.boletos where id = p_boleto and conciliacao in ('automatica', 'confirmada', 'nao_mensalidade')) then
    raise exception 'Este boleto não está conciliado. Recarregue a página.' using errcode = 'P0001';
  end if;
  select id into v_pag from public.pagamentos where boleto_id = p_boleto and desfeito_em is null;
  if v_pag is not null then
    perform public.desfazer_pagamento(v_pag, p_motivo);
  end if;
  update public.boletos
  set conciliacao = 'a_conferir', revisao_manual = true,
      motivo = 'Conciliação desfeita: ' || btrim(p_motivo)
  where id = p_boleto;
end;
$$;

-- Permissões explícitas (o RLS das tabelas continua valendo)
revoke all on function public.pagar_com_boleto(uuid, jsonb) from public, anon;
grant execute on function public.pagar_com_boleto(uuid, jsonb) to authenticated;
revoke all on function public.conciliar_boletos() from public, anon;
revoke all on function public.confirmar_boleto(uuid, jsonb, boolean) from public, anon;
revoke all on function public.marcar_nao_mensalidade(uuid, text) from public, anon;
revoke all on function public.desfazer_conciliacao(uuid, text) from public, anon;
grant execute on function public.pontuar_nome(text, text) to authenticated;
grant execute on function public.separar_sacado(text) to authenticated;
grant execute on function public.conciliar_boletos() to authenticated;
grant execute on function public.confirmar_boleto(uuid, jsonb, boolean) to authenticated;
grant execute on function public.marcar_nao_mensalidade(uuid, text) to authenticated;
grant execute on function public.desfazer_conciliacao(uuid, text) to authenticated;
grant select, insert, update, delete on public.pagamentos, public.pagamento_cobrancas, public.vinculos_sacado,
  public.vinculo_sacado_atletas, public.boletos, public.cobrancas, public.configuracoes to authenticated;

notify pgrst, 'reload schema';
