-- =====================================================================
-- Etapa 7b: baixa manual (Pix e outros), desfazer, isentar/cancelar e baixa em lote
-- Só admin e financeiro (as funções rodam com as permissões de quem chama + checagem).
-- =====================================================================

-- ---------------------------------------------------------------------
-- registrar_pagamento_manual: um pagamento cobrindo uma ou mais cobranças em aberto
-- da mesma atleta. O valor é distribuído pelos meses, do mais antigo para o mais novo;
-- se sobrar, vai para o último mês. Todas as cobranças escolhidas ficam pagas.
-- ---------------------------------------------------------------------
create or replace function public.registrar_pagamento_manual(
  p_atleta uuid,
  p_cobrancas uuid[],
  p_valor numeric,
  p_forma public.forma_pagamento,
  p_data date,
  p_observacao text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_pag uuid;
  v_resto numeric := p_valor;
  v_c record;
  v_parte numeric;
  v_qtd int;
  v_i int := 0;
begin
  if not public.eh_admin_ou_financeiro() then
    raise exception 'Só a administração e o financeiro podem registrar pagamentos.' using errcode = '42501';
  end if;
  if p_forma = 'boleto' then
    raise exception 'Pagamentos por boleto entram pela importação do relatório do Sicoob.' using errcode = 'P0001';
  end if;
  if coalesce(p_valor, 0) <= 0 then
    raise exception 'Informe o valor recebido.' using errcode = 'P0001';
  end if;
  if p_data is null or p_data > public.hoje() then
    raise exception 'A data do pagamento não pode estar no futuro.' using errcode = 'P0001';
  end if;
  if coalesce(array_length(p_cobrancas, 1), 0) = 0 then
    raise exception 'Escolha pelo menos um mês.' using errcode = 'P0001';
  end if;

  select count(*) into v_qtd from public.cobrancas
  where id = any (p_cobrancas) and atleta_id = p_atleta and situacao = 'em_aberto';
  if v_qtd <> array_length(p_cobrancas, 1) then
    raise exception 'Algum mês escolhido não está mais em aberto (pode ter sido pago agora há pouco). Recarregue a página.' using errcode = 'P0001';
  end if;

  insert into public.pagamentos (origem, forma, valor, data_pagamento, observacao)
  values ('manual', p_forma, p_valor, p_data, nullif(btrim(p_observacao), ''))
  returning id into v_pag;

  for v_c in
    select id, valor_esperado from public.cobrancas where id = any (p_cobrancas) order by competencia
  loop
    v_i := v_i + 1;
    v_parte := case when v_i = v_qtd then greatest(v_resto, 0) else least(v_resto, v_c.valor_esperado) end;
    v_resto := v_resto - v_parte;
    insert into public.pagamento_cobrancas (pagamento_id, cobranca_id, valor_alocado) values (v_pag, v_c.id, greatest(v_parte, 0));
    update public.cobrancas set situacao = 'paga' where id = v_c.id;
  end loop;

  return v_pag;
end;
$$;

-- ---------------------------------------------------------------------
-- desfazer_pagamento: marca o pagamento como desfeito (não apaga) e reabre os meses
-- que ele cobria, a não ser que outro pagamento ativo também os cubra.
-- ---------------------------------------------------------------------
create or replace function public.desfazer_pagamento(p_pagamento uuid, p_motivo text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.eh_admin_ou_financeiro() then
    raise exception 'Só a administração e o financeiro podem desfazer pagamentos.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_motivo, '')) = '' then
    raise exception 'Informe o motivo (ex.: lançado na atleta errada).' using errcode = 'P0001';
  end if;
  update public.pagamentos
  set desfeito_em = now(), desfeito_por = auth.uid(), desfeito_motivo = btrim(p_motivo)
  where id = p_pagamento and desfeito_em is null;
  if not found then
    raise exception 'Este pagamento não existe ou já foi desfeito. Recarregue a página.' using errcode = 'P0001';
  end if;

  update public.cobrancas c set situacao = 'em_aberto'
  where c.id in (select cobranca_id from public.pagamento_cobrancas where pagamento_id = p_pagamento)
    and c.situacao = 'paga'
    and not exists (
      select 1 from public.pagamento_cobrancas pc join public.pagamentos p on p.id = pc.pagamento_id
      where pc.cobranca_id = c.id and p.desfeito_em is null
    );
end;
$$;

-- ---------------------------------------------------------------------
-- alterar_situacao_cobranca: isentar ou cancelar uma cobrança em aberto, ou reabrir
-- uma isenta/cancelada. O motivo fica na observação da cobrança (e na auditoria).
-- ---------------------------------------------------------------------
create or replace function public.alterar_situacao_cobranca(p_cobranca uuid, p_situacao public.situacao_cobranca, p_motivo text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_atual public.situacao_cobranca;
begin
  if not public.eh_admin_ou_financeiro() then
    raise exception 'Só a administração e o financeiro podem alterar cobranças.' using errcode = '42501';
  end if;
  select situacao into v_atual from public.cobrancas where id = p_cobranca for update;
  if not found then
    raise exception 'Cobrança não encontrada. Recarregue a página.' using errcode = 'P0001';
  end if;
  if p_situacao in ('isenta', 'cancelada') and v_atual <> 'em_aberto' then
    raise exception 'Só dá para isentar ou cancelar um mês em aberto.' using errcode = 'P0001';
  end if;
  if p_situacao = 'em_aberto' and v_atual not in ('isenta', 'cancelada') then
    raise exception 'Só dá para reabrir um mês isento ou cancelado. Para um mês pago, desfaça o pagamento.' using errcode = 'P0001';
  end if;
  if p_situacao = 'paga' then
    raise exception 'Para marcar como paga, registre o pagamento.' using errcode = 'P0001';
  end if;
  if p_situacao in ('isenta', 'cancelada') and btrim(coalesce(p_motivo, '')) = '' then
    raise exception 'Informe o motivo.' using errcode = 'P0001';
  end if;
  update public.cobrancas
  set situacao = p_situacao,
      observacao = case when p_situacao = 'em_aberto' then null else btrim(p_motivo) end
  where id = p_cobranca;
end;
$$;

-- ---------------------------------------------------------------------
-- registrar_baixa_lote: marca várias cobranças como pagas de uma vez (ex.: janeiro de
-- 2027 pago antes do sistema existir). Um pagamento por cobrança, com o valor esperado.
-- ---------------------------------------------------------------------
create or replace function public.registrar_baixa_lote(
  p_cobrancas uuid[],
  p_forma public.forma_pagamento,
  p_data date,
  p_observacao text
)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_c record;
  v_n int := 0;
begin
  if not public.eh_admin_ou_financeiro() then
    raise exception 'Só a administração e o financeiro podem dar baixa.' using errcode = '42501';
  end if;
  for v_c in
    select id, atleta_id, valor_esperado from public.cobrancas
    where id = any (p_cobrancas) and situacao = 'em_aberto' and valor_esperado > 0
  loop
    perform public.registrar_pagamento_manual(v_c.atleta_id, array[v_c.id], v_c.valor_esperado, p_forma, p_data, p_observacao);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------
-- vw_cobrancas: acrescenta a forma e a data do pagamento ativo (se houver)
-- ---------------------------------------------------------------------
create or replace view public.vw_cobrancas
with (security_invoker = true)
as
select
  c.*,
  case when c.situacao = 'em_aberto' and c.vencimento < public.hoje() then 'em_atraso' else c.situacao::text end as situacao_atual,
  a.nome as atleta_nome,
  n.nome as nucleo_nome,
  t.nome as turma_nome,
  pg.forma::text as pagamento_forma,
  pg.data_pagamento as pagamento_data,
  pg.id as pagamento_id
from public.cobrancas c
left join public.atletas a on a.id = c.atleta_id
left join public.nucleos n on n.id = c.nucleo_id
left join public.turmas t on t.id = c.turma_id
left join lateral (
  select p.id, p.forma, p.data_pagamento
  from public.pagamento_cobrancas pc join public.pagamentos p on p.id = pc.pagamento_id
  where pc.cobranca_id = c.id and p.desfeito_em is null
  order by p.criado_em desc
  limit 1
) pg on true;

-- Permissões explícitas (o RLS das tabelas continua valendo)
grant select on public.vw_cobrancas to authenticated;
revoke all on function public.registrar_pagamento_manual(uuid, uuid[], numeric, public.forma_pagamento, date, text) from public, anon;
revoke all on function public.desfazer_pagamento(uuid, text) from public, anon;
revoke all on function public.alterar_situacao_cobranca(uuid, public.situacao_cobranca, text) from public, anon;
revoke all on function public.registrar_baixa_lote(uuid[], public.forma_pagamento, date, text) from public, anon;
grant execute on function public.registrar_pagamento_manual(uuid, uuid[], numeric, public.forma_pagamento, date, text) to authenticated;
grant execute on function public.desfazer_pagamento(uuid, text) to authenticated;
grant execute on function public.alterar_situacao_cobranca(uuid, public.situacao_cobranca, text) to authenticated;
grant execute on function public.registrar_baixa_lote(uuid[], public.forma_pagamento, date, text) to authenticated;

notify pgrst, 'reload schema';
