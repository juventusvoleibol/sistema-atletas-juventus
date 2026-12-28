-- =====================================================================
-- Exclusão definitiva (LGPD) completa (auditoria independente, achado A2).
-- Antes, sobravam dados pessoais nas linhas com problema da importação, nos boletos
-- (sacado, sugestão e motivo), nos vínculos de sacado, nas observações de pagamentos e
-- cobranças, nas listas geradas e nas cópias desses registros no histórico.
-- Também: linha com problema resolvida ou tirada da lista não guarda mais a cópia dos dados.
-- =====================================================================
create or replace function public.excluir_atleta_lgpd(p_atleta uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome text;
  v_nome_norm text;
  v_cpf text;
  v_resps uuid[];
  v_resp_cpfs text[];
  v_resp_nomes text[];
  v_cobs uuid[];
  v_pags uuid[];
  v_bols uuid[];
  v_vincs uuid[];
  v_apagado constant text := 'apagado a pedido (LGPD)';
begin
  if not public.eh_admin() then
    raise exception 'Só a administração pode fazer a exclusão definitiva.' using errcode = '42501';
  end if;
  select nome, nome_normalizado, cpf into v_nome, v_nome_norm, v_cpf from public.atletas where id = p_atleta;
  if not found then
    raise exception 'Atleta não encontrada.' using errcode = 'P0002';
  end if;
  if btrim(coalesce(p_motivo, '')) = '' then
    raise exception 'Informe o motivo da exclusão (ex.: pedido da família em dd/mm).' using errcode = 'P0001';
  end if;

  -- responsáveis ligados só a esta atleta (os de irmãos ficam)
  select coalesce(array_agg(r.id), '{}'), coalesce(array_agg(r.cpf) filter (where r.cpf is not null), '{}'),
         coalesce(array_agg(public.normalizar(r.nome)), '{}')
  into v_resps, v_resp_cpfs, v_resp_nomes
  from public.responsaveis r
  where r.id in (
    select ar.responsavel_id from public.atleta_responsaveis ar
    where ar.atleta_id = p_atleta
      and not exists (select 1 from public.atleta_responsaveis o where o.responsavel_id = ar.responsavel_id and o.atleta_id <> p_atleta)
  );

  -- o que está ligado à atleta, antes de apagar as ligações
  select coalesce(array_agg(id), '{}') into v_cobs from public.cobrancas where atleta_id = p_atleta;
  select coalesce(array_agg(distinct pc.pagamento_id), '{}') into v_pags
    from public.pagamento_cobrancas pc where pc.cobranca_id = any (v_cobs);
  select coalesce(array_agg(vinculo_id), '{}') into v_vincs from public.vinculo_sacado_atletas where atleta_id = p_atleta;
  select coalesce(array_agg(distinct b.id), '{}') into v_bols
  from public.boletos b
  where b.id in (select boleto_id from public.pagamentos where id = any (v_pags) and boleto_id is not null)
     or exists (select 1 from jsonb_array_elements(coalesce(b.sugestao -> 'atletas', '[]'::jsonb)) x where x ->> 'id' = p_atleta::text)
     or exists (select 1 from jsonb_array_elements(coalesce(b.sugestao -> 'alocacoes', '[]'::jsonb)) x where (x ->> 'cobranca_id')::uuid = any (v_cobs))
     or b.sacado_normalizado in (select sacado_normalizado from public.vinculos_sacado where id = any (v_vincs));

  -- desliga a auditoria detalhada só nesta transação
  perform set_config('app.exclusao_lgpd', 'on', true);

  delete from public.atletas where id = p_atleta;          -- leva matrícula, desconto, ligações e vínculos
  delete from public.responsaveis where id = any (v_resps);
  delete from public.vinculos_sacado where id = any (v_vincs);

  -- boletos: o registro financeiro fica, sem quem pagou
  update public.boletos b set
    sacado = 'EXCLUÍDO (LGPD)',
    motivo = case when b.motivo is null then null else v_apagado end,
    sugestao = case when b.sugestao is null then null else
      b.sugestao
      || jsonb_build_object('atletas', coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(b.sugestao -> 'atletas', '[]'::jsonb)) x
                                                 where x ->> 'id' <> p_atleta::text), '[]'::jsonb))
      || jsonb_build_object('alocacoes', coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(b.sugestao -> 'alocacoes', '[]'::jsonb)) x
                                                   where not ((x ->> 'cobranca_id')::uuid = any (v_cobs))), '[]'::jsonb))
    end
  where b.id = any (v_bols);

  -- textos livres de pagamentos e cobranças (ex.: "Pix da mãe da atleta X")
  update public.pagamentos set
    observacao = case when observacao is null then null else v_apagado end,
    desfeito_motivo = case when desfeito_motivo is null then null else v_apagado end
  where id = any (v_pags);
  update public.cobrancas set observacao = case when observacao is null then null else v_apagado end
  where id = any (v_cobs);

  -- linhas com problema da importação com o CPF ou o nome da atleta ou de quem saiu junto
  update public.importacao_pendencias p set dados = '{}'::jsonb, resolvido = true, resolvido_em = coalesce(resolvido_em, now())
  where public.normalizar(p.dados ->> '__nome') = v_nome_norm
     or exists (
       select 1 from jsonb_each_text(p.dados) e
       where regexp_replace(e.value, '\D', '', 'g') in (select v_cpf union all select unnest(v_resp_cpfs))
          or public.normalizar(e.value) = v_nome_norm
          or public.normalizar(e.value) = any (v_resp_nomes)
     );

  -- listas geradas: tira a atleta e o nome dela dos filtros e do título
  update public.listas_geradas set
    atleta_ids = array_remove(atleta_ids, p_atleta),
    titulo = replace(titulo, v_nome, '[excluído]'),
    filtros = case when filtros is null then null else replace(filtros::text, v_nome, '[excluído]')::jsonb end
  where p_atleta = any (atleta_ids) or position(v_nome in titulo) > 0 or position(v_nome in coalesce(filtros::text, '')) > 0;

  -- apaga os dados pessoais das cópias antigas no histórico
  update public.auditoria set antes = null, depois = null
  where atleta_id = p_atleta
     or (tabela = 'responsaveis' and registro_id = any (select r::text from unnest(v_resps) r))
     or (tabela = 'boletos' and registro_id = any (select b::text from unnest(v_bols) b))
     or (tabela = 'pagamentos' and registro_id = any (select x::text from unnest(v_pags) x))
     or (tabela = 'cobrancas' and registro_id = any (select x::text from unnest(v_cobs) x))
     or (tabela in ('vinculos_sacado', 'vinculo_sacado_atletas') and registro_id = any (select x::text from unnest(v_vincs) x));

  insert into public.auditoria (tabela, registro_id, atleta_id, acao, depois)
  values ('atletas', p_atleta::text, p_atleta, 'exclusao_lgpd', jsonb_build_object('motivo', btrim(p_motivo)));

  perform set_config('app.exclusao_lgpd', 'off', true);
end;
$$;

revoke execute on function public.excluir_atleta_lgpd(uuid, text) from public, anon;
grant execute on function public.excluir_atleta_lgpd(uuid, text) to authenticated;

-- Linha com problema resolvida (importada ou tirada da lista) não guarda mais a cópia dos dados
create or replace function public.limpar_pendencia_resolvida()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.resolvido then
    new.dados := '{}'::jsonb;
  end if;
  return new;
end;
$$;
revoke execute on function public.limpar_pendencia_resolvida() from public, anon;

create trigger importacao_pendencias_limpar before insert or update on public.importacao_pendencias
  for each row execute function public.limpar_pendencia_resolvida();

update public.importacao_pendencias set dados = '{}'::jsonb where resolvido and dados <> '{}'::jsonb;
