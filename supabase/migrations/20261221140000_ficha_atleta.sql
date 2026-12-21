-- =====================================================================
-- Etapa 4: gravar a ficha da atleta de uma vez só e exclusão definitiva (LGPD)
-- =====================================================================

-- ---------------------------------------------------------------------
-- salvar_atleta(dados): cria ou atualiza atleta, matrícula, responsáveis e desconto
-- numa única transação (ou grava tudo, ou nada).
-- Roda com as permissões de quem chama (security invoker): o RLS decide quem pode.
--
-- dados = {
--   id: uuid | null,                       -- vazio = atleta nova
--   atleta: { nome, cpf, data_nascimento, ... , dados_extras: {...} },
--                                          -- só as chaves enviadas são alteradas
--   matricula: { temporada, turma_id, situacao, data_entrada } | null,
--   responsaveis: [ { id, nome, cpf, celular, email, parentesco, financeiro } ] | null,
--   financeiro: { desconto_tipo, desconto_valor, desconto_motivo } | null
-- }
-- ---------------------------------------------------------------------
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

      if v_resp_id is not null and v_resp_id is distinct from nullif(v_r ->> 'id', '')::uuid then
        -- pessoa já cadastrada (ex.: pai de uma irmã) e ainda não ligada por esta ficha:
        -- só completa o que estiver vazio, nunca apaga dados que já existem
        update public.responsaveis set
          nome = coalesce(nullif(btrim(v_r ->> 'nome'), ''), nome),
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
    delete from public.atleta_responsaveis where atleta_id = v_id and not (responsavel_id = any (v_resp_ids));
    update public.atleta_responsaveis set financeiro = false
    where atleta_id = v_id and financeiro and responsavel_id is distinct from v_fin;

    for v_r, v_resp_id in
      select e.valor, v_resp_ids[e.ordem::int]
      from jsonb_array_elements(dados -> 'responsaveis') with ordinality as e(valor, ordem)
    loop
      insert into public.atleta_responsaveis (atleta_id, responsavel_id, parentesco, financeiro)
      values (v_id, v_resp_id, lower(btrim(v_r ->> 'parentesco')), coalesce((v_r ->> 'financeiro')::boolean, false))
      on conflict (atleta_id, responsavel_id) do update set
        parentesco = excluded.parentesco,
        financeiro = excluded.financeiro;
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
-- excluir_atleta_lgpd(atleta, motivo): exclusão definitiva a pedido (LGPD).
-- Apaga a atleta, as matrículas, o desconto, as ligações e os responsáveis que só
-- ela tinha; apaga os dados pessoais das cópias na auditoria e deixa só o registro
-- "excluído a pedido, em data, por usuário". Cobranças e pagamentos ficam, sem a pessoa.
-- Só o admin pode.
-- ---------------------------------------------------------------------
create or replace function public.excluir_atleta_lgpd(p_atleta uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_resps uuid[];
begin
  if not public.eh_admin() then
    raise exception 'Só a administração pode fazer a exclusão definitiva.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.atletas where id = p_atleta) then
    raise exception 'Atleta não encontrada.' using errcode = 'P0002';
  end if;
  if btrim(coalesce(p_motivo, '')) = '' then
    raise exception 'Informe o motivo da exclusão (ex.: pedido da família em dd/mm).' using errcode = 'P0001';
  end if;

  -- responsáveis ligados só a esta atleta (os de irmãos ficam)
  select coalesce(array_agg(ar.responsavel_id), '{}') into v_resps
  from public.atleta_responsaveis ar
  where ar.atleta_id = p_atleta
    and not exists (select 1 from public.atleta_responsaveis o where o.responsavel_id = ar.responsavel_id and o.atleta_id <> p_atleta);

  -- desliga a auditoria detalhada só nesta transação
  perform set_config('app.exclusao_lgpd', 'on', true);

  delete from public.atletas where id = p_atleta;          -- leva matrícula, desconto, ligações e vínculos
  delete from public.responsaveis where id = any (v_resps);
  update public.importacao_pendencias set dados = '{}'::jsonb
    where dados ->> 'atleta_id' = p_atleta::text;

  -- apaga os dados pessoais das cópias antigas
  update public.auditoria set antes = null, depois = null
  where atleta_id = p_atleta
     or (tabela = 'responsaveis' and registro_id = any (select r::text from unnest(v_resps) r));

  insert into public.auditoria (tabela, registro_id, atleta_id, acao, depois)
  values ('atletas', p_atleta::text, p_atleta, 'exclusao_lgpd', jsonb_build_object('motivo', btrim(p_motivo)));

  perform set_config('app.exclusao_lgpd', 'off', true);
end;
$$;

revoke all on function public.excluir_atleta_lgpd(uuid, text) from public, anon;
grant execute on function public.excluir_atleta_lgpd(uuid, text) to authenticated;
