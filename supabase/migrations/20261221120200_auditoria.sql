-- =====================================================================
-- Auditoria: toda criação, alteração e exclusão nas tabelas principais
-- fica registrada pelo próprio banco (quem, quando, antes e depois).
-- =====================================================================

create table public.auditoria (
  id bigint generated always as identity primary key,
  tabela text not null,
  registro_id text not null,
  atleta_id uuid, -- preenchido quando o registro é de uma atleta (facilita o histórico e a exclusão LGPD)
  acao text not null check (acao in ('insert', 'update', 'delete', 'exclusao_lgpd')),
  antes jsonb,
  depois jsonb,
  usuario_id uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
create index auditoria_registro_idx on public.auditoria (tabela, registro_id);
create index auditoria_atleta_idx on public.auditoria (atleta_id) where atleta_id is not null;
create index auditoria_data_idx on public.auditoria (criado_em desc);

-- Gatilho genérico. Em alterações, guarda só as colunas que mudaram.
-- Argumento opcional: nome da coluna usada como registro_id (padrão: id).
create or replace function public.auditar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_depois jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_linha jsonb := coalesce(v_depois, v_antes);
  v_coluna_id text := coalesce(tg_argv[0], 'id');
  v_ignorar text[] := array['atualizado_em', 'nome_normalizado', 'sacado_normalizado'];
  v_atleta uuid;
  k text;
begin
  -- A exclusão definitiva (LGPD) desliga a auditoria detalhada na própria transação
  if current_setting('app.exclusao_lgpd', true) = 'on' then
    return coalesce(new, old);
  end if;

  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(v_depois) loop
      if k = any (v_ignorar) or v_antes -> k is not distinct from v_depois -> k then
        v_antes := v_antes - k;
        v_depois := v_depois - k;
      end if;
    end loop;
    if v_depois = '{}'::jsonb then
      return new; -- nada mudou de fato
    end if;
  end if;

  if tg_table_name = 'atletas' then
    v_atleta := (v_linha ->> 'id')::uuid;
  elsif v_linha ? 'atleta_id' then
    v_atleta := (v_linha ->> 'atleta_id')::uuid;
  end if;

  insert into public.auditoria (tabela, registro_id, atleta_id, acao, antes, depois)
  values (tg_table_name, v_linha ->> v_coluna_id, v_atleta, lower(tg_op), v_antes, v_depois);

  return coalesce(new, old);
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'perfis', 'nucleos', 'turmas', 'precos', 'regras_categoria', 'campos_definicao', 'atletas', 'matriculas', 'responsaveis', 'cobrancas', 'pagamentos',
    'vinculos_sacado'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function public.auditar()',
      t || '_auditoria', t
    );
  end loop;
end;
$$;

-- Tabelas sem coluna "id": usam outra coluna como identificação
create trigger temporadas_auditoria after insert or update or delete on public.temporadas
  for each row execute function public.auditar('ano');
create trigger configuracoes_auditoria after insert or update or delete on public.configuracoes
  for each row execute function public.auditar('chave');
create trigger atleta_financeiro_auditoria after insert or update or delete on public.atleta_financeiro
  for each row execute function public.auditar('atleta_id');
create trigger atleta_responsaveis_auditoria after insert or update or delete on public.atleta_responsaveis
  for each row execute function public.auditar('responsavel_id');
create trigger turma_treinadores_auditoria after insert or update or delete on public.turma_treinadores
  for each row execute function public.auditar('turma_id');
create trigger pagamento_cobrancas_auditoria after insert or update or delete on public.pagamento_cobrancas
  for each row execute function public.auditar('cobranca_id');
create trigger vinculo_sacado_atletas_auditoria after insert or update or delete on public.vinculo_sacado_atletas
  for each row execute function public.auditar('vinculo_id');
