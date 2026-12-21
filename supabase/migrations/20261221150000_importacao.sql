-- =====================================================================
-- Etapa 5: importação dos formulários do Google
-- 1) salvar_atleta ganha o modo 'mesclar', usado pela importação
-- 2) importar_formularios grava uma planilha inteira numa transação só
-- =====================================================================

create or replace function public.salvar_atleta(dados jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := nullif(dados ->> 'id', '')::uuid;
  v_a jsonb := coalesce(dados -> 'atleta', '{}'::jsonb);
  v_atual public.atletas;
  v_novo public.atletas;
  v_m jsonb := dados -> 'matricula';
  v_r jsonb;
  v_resp_id uuid;
  v_resp_ids uuid[] := '{}';
  v_fin uuid;
  -- 'mesclar' (importação): não tira da ficha quem não veio na planilha e não muda o
  -- responsável financeiro quando a planilha não decide
  v_mesclar boolean := coalesce(dados ->> 'responsaveis_modo', '') = 'mesclar';
  v_f jsonb := dados -> 'financeiro';
begin
  -- Atleta -----------------------------------------------------------
  if v_id is null then
    v_novo := jsonb_populate_record(null::public.atletas, v_a - 'dados_extras');
    insert into public.atletas (
      nome, cpf, data_nascimento, categoria_manual_id, altura, celular, escola, serie, turno,
      endereco, clube_anterior, posicao, mao_dominante, dados_extras
    ) values (
      v_novo.nome, v_novo.cpf, v_novo.data_nascimento, v_novo.categoria_manual_id, v_novo.altura, v_novo.celular,
      v_novo.escola, v_novo.serie, v_novo.turno, v_novo.endereco, v_novo.clube_anterior, v_novo.posicao,
      v_novo.mao_dominante, jsonb_strip_nulls(coalesce(v_a -> 'dados_extras', '{}'::jsonb))
    )
    returning id into v_id;
  else
    select * into v_atual from public.atletas where id = v_id for update;
    if not found then
      raise exception 'Atleta não encontrada, ou sem permissão para editar.' using errcode = 'P0002';
    end if;
    -- aplica só as chaves enviadas por cima do registro atual
    v_novo := jsonb_populate_record(v_atual, v_a - 'dados_extras');
    update public.atletas set
      nome = v_novo.nome,
      cpf = v_novo.cpf,
      data_nascimento = v_novo.data_nascimento,
      categoria_manual_id = v_novo.categoria_manual_id,
      altura = v_novo.altura,
      celular = v_novo.celular,
      escola = v_novo.escola,
      serie = v_novo.serie,
      turno = v_novo.turno,
      endereco = v_novo.endereco,
      clube_anterior = v_novo.clube_anterior,
      posicao = v_novo.posicao,
      mao_dominante = v_novo.mao_dominante,
      -- campos extras: os enviados substituem; null apaga; os outros (ex.: arquivados) ficam
      dados_extras = jsonb_strip_nulls(coalesce(v_atual.dados_extras, '{}'::jsonb) || coalesce(v_a -> 'dados_extras', '{}'::jsonb))
    where id = v_id;
  end if;

  -- Matrícula da temporada -------------------------------------------
  if v_m is not null then
    insert into public.matriculas (atleta_id, temporada, turma_id, situacao, data_entrada)
    values (
      v_id,
      (v_m ->> 'temporada')::int,
      (v_m ->> 'turma_id')::uuid,
      coalesce(nullif(v_m ->> 'situacao', ''), 'ativa')::public.situacao_matricula,
      coalesce(nullif(v_m ->> 'data_entrada', '')::date, (now() at time zone 'America/Sao_Paulo')::date)
    )
    on conflict (atleta_id, temporada) do update set
      turma_id = excluded.turma_id,
      situacao = excluded.situacao,
      data_entrada = case when v_m ? 'data_entrada' and nullif(v_m ->> 'data_entrada', '') is not null
                          then excluded.data_entrada else public.matriculas.data_entrada end;
  end if;

  -- Responsáveis -----------------------------------------------------
  if dados ? 'responsaveis' and jsonb_typeof(dados -> 'responsaveis') = 'array' then
    for v_r in select * from jsonb_array_elements(dados -> 'responsaveis') loop
      v_resp_id := null;
      -- mesmo CPF = mesma pessoa (liga irmãos ao mesmo pai ou mãe)
      if nullif(v_r ->> 'cpf', '') is not null then
        select id into v_resp_id from public.responsaveis where cpf = v_r ->> 'cpf';
      end if;
      -- importação: sem CPF conhecido, reaproveita o pai/mãe que já está na ficha
      -- (a menos que os dois tenham CPF e sejam diferentes), para reimportar não duplicar ninguém
      if v_resp_id is null and v_mesclar then
        select ar.responsavel_id into v_resp_id
        from public.atleta_responsaveis ar join public.responsaveis r on r.id = ar.responsavel_id
        where ar.atleta_id = v_id and ar.parentesco = lower(btrim(v_r ->> 'parentesco'))
          and (r.cpf is null or nullif(v_r ->> 'cpf', '') is null or r.cpf = v_r ->> 'cpf')
        limit 1;
      end if;

      if v_resp_id is not null and v_resp_id is distinct from nullif(v_r ->> 'id', '')::uuid then
        -- pessoa já cadastrada (ex.: pai de uma irmã) e ainda não ligada por esta ficha:
        -- só completa o que estiver vazio, nunca apaga dados que já existem
        update public.responsaveis set
          nome = coalesce(nullif(btrim(v_r ->> 'nome'), ''), nome),
          cpf = coalesce(cpf, nullif(v_r ->> 'cpf', '')),
          celular = coalesce(nullif(v_r ->> 'celular', ''), celular),
          email = coalesce(nullif(v_r ->> 'email', ''), email)
        where id = v_resp_id;
      elsif nullif(v_r ->> 'id', '') is not null then
        -- a mesma pessoa que já estava na ficha: o que foi editado vale (inclusive apagar)
        v_resp_id := (v_r ->> 'id')::uuid;
        update public.responsaveis set
          nome = v_r ->> 'nome',
          cpf = nullif(v_r ->> 'cpf', ''),
          celular = nullif(v_r ->> 'celular', ''),
          email = nullif(v_r ->> 'email', '')
        where id = v_resp_id;
      else
        insert into public.responsaveis (nome, cpf, celular, email)
        values (v_r ->> 'nome', nullif(v_r ->> 'cpf', ''), nullif(v_r ->> 'celular', ''), nullif(v_r ->> 'email', ''))
        returning id into v_resp_id;
      end if;

      if v_resp_id = any (v_resp_ids) then
        raise exception 'A mesma pessoa responsável aparece duas vezes. Confira os CPFs.' using errcode = 'P0001';
      end if;
      v_resp_ids := v_resp_ids || v_resp_id;
      if coalesce((v_r ->> 'financeiro')::boolean, false) then
        v_fin := v_resp_id;
      end if;
    end loop;

    -- tira as ligações que saíram da ficha e zera o financeiro antes de remarcar
    if not v_mesclar then
      delete from public.atleta_responsaveis where atleta_id = v_id and not (responsavel_id = any (v_resp_ids));
    else
      -- importação: se veio outro pai (ou outra mãe), troca só essa ligação; os demais ficam
      delete from public.atleta_responsaveis ar
      where ar.atleta_id = v_id and ar.parentesco in ('pai', 'mae')
        and not (ar.responsavel_id = any (v_resp_ids))
        and ar.parentesco in (select lower(btrim(e ->> 'parentesco')) from jsonb_array_elements(dados -> 'responsaveis') e);
    end if;
    if not v_mesclar or v_fin is not null then
      update public.atleta_responsaveis set financeiro = false
      where atleta_id = v_id and financeiro and responsavel_id is distinct from v_fin;
    end if;

    for v_r, v_resp_id in
      select e.valor, v_resp_ids[e.ordem::int]
      from jsonb_array_elements(dados -> 'responsaveis') with ordinality as e(valor, ordem)
    loop
      insert into public.atleta_responsaveis (atleta_id, responsavel_id, parentesco, financeiro)
      values (v_id, v_resp_id, lower(btrim(v_r ->> 'parentesco')), coalesce((v_r ->> 'financeiro')::boolean, false))
      on conflict (atleta_id, responsavel_id) do update set
        parentesco = excluded.parentesco,
        financeiro = case when v_mesclar and v_fin is null then public.atleta_responsaveis.financeiro else excluded.financeiro end;
    end loop;

    if not exists (select 1 from public.atleta_responsaveis where atleta_id = v_id) then
      raise exception 'Cadastre pelo menos uma pessoa responsável, com nome.' using errcode = 'P0001';
    end if;
  end if;

  -- Desconto ou bolsa ------------------------------------------------
  if v_f is not null then
    if nullif(v_f ->> 'desconto_tipo', '') is null then
      delete from public.atleta_financeiro where atleta_id = v_id;
    else
      insert into public.atleta_financeiro (atleta_id, desconto_tipo, desconto_valor, desconto_motivo)
      values (v_id, (v_f ->> 'desconto_tipo')::public.tipo_desconto, (v_f ->> 'desconto_valor')::numeric, nullif(v_f ->> 'desconto_motivo', ''))
      on conflict (atleta_id) do update set
        desconto_tipo = excluded.desconto_tipo,
        desconto_valor = excluded.desconto_valor,
        desconto_motivo = excluded.desconto_motivo;
    end if;
  end if;

  return v_id;
end;
$$;

revoke all on function public.salvar_atleta(jsonb) from public, anon;
grant execute on function public.salvar_atleta(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- importar_formularios(dados): grava todas as linhas boas de uma planilha, as
-- pendências (linhas com problema) e a ligação das colunas do núcleo.
-- Se qualquer linha falhar, nada é gravado. Só o admin pode.
--
-- dados = {
--   nucleo_id, temporada, arquivo_nome, arquivo_hash,
--   mapeamento: [ { pergunta_normalizada, destino } ],
--   linhas: [ { linha, atleta, matricula, responsaveis, responsaveis_modo } ],
--   pendencias: [ { linha, dados, problema, bloqueante } ],
--   avisos: int
-- }
-- ---------------------------------------------------------------------
create or replace function public.importar_formularios(dados jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_imp uuid;
  v_item jsonb;
  v_id uuid;
  v_criadas int := 0;
  v_atualizadas int := 0;
  v_resumo jsonb;
begin
  if not public.eh_admin() then
    raise exception 'Só a administração pode importar formulários.' using errcode = '42501';
  end if;

  insert into public.importacoes_forms (nucleo_id, temporada, arquivo_nome, arquivo_hash)
  values ((dados ->> 'nucleo_id')::uuid, (dados ->> 'temporada')::int, dados ->> 'arquivo_nome', dados ->> 'arquivo_hash')
  returning id into v_imp;

  -- a ligação das colunas fica salva para as próximas importações do núcleo
  insert into public.mapeamentos_forms (nucleo_id, pergunta_normalizada, destino)
  select (dados ->> 'nucleo_id')::uuid, m ->> 'pergunta_normalizada', m ->> 'destino'
  from jsonb_array_elements(coalesce(dados -> 'mapeamento', '[]'::jsonb)) m
  on conflict (nucleo_id, pergunta_normalizada) do update set destino = excluded.destino;

  for v_item in select * from jsonb_array_elements(coalesce(dados -> 'linhas', '[]'::jsonb)) loop
    begin
      select id into v_id from public.atletas where cpf = v_item -> 'atleta' ->> 'cpf';
      if v_id is null then v_criadas := v_criadas + 1; else v_atualizadas := v_atualizadas + 1; end if;
      v_id := public.salvar_atleta(v_item || jsonb_build_object('id', v_id));
      update public.matriculas set importacao_id = v_imp
      where atleta_id = v_id and temporada = (v_item -> 'matricula' ->> 'temporada')::int;
    exception when others then
      raise exception 'Linha %: %', v_item ->> 'linha', sqlerrm using errcode = sqlstate;
    end;
  end loop;

  -- linhas com problema de importações anteriores deste núcleo que voltaram nesta planilha
  -- (importadas agora ou com problema de novo) deixam de aparecer: vale a mais recente
  update public.importacao_pendencias p set resolvido = true, resolvido_em = now(), resolvido_por = auth.uid()
  where not p.resolvido
    and p.importacao_id in (select id from public.importacoes_forms where nucleo_id = (importar_formularios.dados ->> 'nucleo_id')::uuid and id <> v_imp)
    and public.normalizar(p.dados ->> '__nome') in (
      select public.normalizar(l -> 'atleta' ->> 'nome') from jsonb_array_elements(coalesce(importar_formularios.dados -> 'linhas', '[]'::jsonb)) l
      union
      select public.normalizar(x -> 'dados' ->> '__nome') from jsonb_array_elements(coalesce(importar_formularios.dados -> 'pendencias', '[]'::jsonb)) x
    );

  insert into public.importacao_pendencias (importacao_id, linha, dados, problema, bloqueante)
  select v_imp, (p ->> 'linha')::int, coalesce(p -> 'dados', '{}'::jsonb), p ->> 'problema', coalesce((p ->> 'bloqueante')::boolean, true)
  from jsonb_array_elements(coalesce(importar_formularios.dados -> 'pendencias', '[]'::jsonb)) p;

  v_resumo := jsonb_build_object(
    'importacao_id', v_imp,
    'criadas', v_criadas,
    'atualizadas', v_atualizadas,
    'problemas', jsonb_array_length(coalesce(dados -> 'pendencias', '[]'::jsonb)),
    'avisos', coalesce((dados ->> 'avisos')::int, 0)
  );
  update public.importacoes_forms set resumo = v_resumo where id = v_imp;
  return v_resumo;
end;
$$;

revoke all on function public.importar_formularios(jsonb) from public, anon;
grant execute on function public.importar_formularios(jsonb) to authenticated;
