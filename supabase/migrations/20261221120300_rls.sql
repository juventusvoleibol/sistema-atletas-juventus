-- =====================================================================
-- Permissões (RLS) por perfil. Valem mesmo para quem chamar a API direto.
--   admin      : tudo
--   financeiro : vê o cadastro; mexe em mensalidades e descontos
--   treinador  : vê o cadastro; não vê nada de dinheiro; registra listas
-- Usuário sem perfil ou inativo não vê nada.
-- =====================================================================

-- Liga o RLS em todas as tabelas do esquema public
do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

-- Visitante sem login (anon) não acessa nenhuma tabela
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- ---------------------------------------------------------------------
-- Padrão 1: todos os usuários ativos veem; só o admin altera
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'nucleos', 'turmas', 'turma_treinadores', 'temporadas', 'regras_categoria', 'campos_definicao',
    'atletas', 'matriculas', 'responsaveis', 'atleta_responsaveis'
  ] loop
    execute format('create policy "ativos veem" on public.%I for select to authenticated using (public.usuario_ativo())', t);
    execute format('create policy "admin insere" on public.%I for insert to authenticated with check (public.eh_admin())', t);
    execute format('create policy "admin altera" on public.%I for update to authenticated using (public.eh_admin()) with check (public.eh_admin())', t);
    execute format('create policy "admin exclui" on public.%I for delete to authenticated using (public.eh_admin())', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- Padrão 2: admin e financeiro veem; só o admin altera
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['precos', 'configuracoes'] loop
    execute format('create policy "admin e financeiro veem" on public.%I for select to authenticated using (public.eh_admin_ou_financeiro())', t);
    execute format('create policy "admin insere" on public.%I for insert to authenticated with check (public.eh_admin())', t);
    execute format('create policy "admin altera" on public.%I for update to authenticated using (public.eh_admin()) with check (public.eh_admin())', t);
    execute format('create policy "admin exclui" on public.%I for delete to authenticated using (public.eh_admin())', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- Padrão 3: admin e financeiro veem e alteram (dinheiro)
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'atleta_financeiro', 'cobrancas', 'pagamentos', 'pagamento_cobrancas', 'relatorios_banco',
    'boletos', 'vinculos_sacado', 'vinculo_sacado_atletas'
  ] loop
    execute format('create policy "admin e financeiro veem" on public.%I for select to authenticated using (public.eh_admin_ou_financeiro())', t);
    execute format('create policy "admin e financeiro inserem" on public.%I for insert to authenticated with check (public.eh_admin_ou_financeiro())', t);
    execute format('create policy "admin e financeiro alteram" on public.%I for update to authenticated using (public.eh_admin_ou_financeiro()) with check (public.eh_admin_ou_financeiro())', t);
    execute format('create policy "admin e financeiro excluem" on public.%I for delete to authenticated using (public.eh_admin_ou_financeiro())', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- Padrão 4: só o admin (importação dos formulários)
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['importacoes_forms', 'mapeamentos_forms', 'importacao_pendencias'] loop
    execute format('create policy "admin faz tudo" on public.%I for all to authenticated using (public.eh_admin()) with check (public.eh_admin())', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- Perfis: cada um vê o próprio; usuários ativos veem os nomes dos outros;
-- só o admin cria, altera ou exclui.
-- ---------------------------------------------------------------------
create policy "ve o proprio ou ativos veem" on public.perfis for select to authenticated
  using (id = auth.uid() or public.usuario_ativo());
create policy "admin insere" on public.perfis for insert to authenticated with check (public.eh_admin());
create policy "admin altera" on public.perfis for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy "admin exclui" on public.perfis for delete to authenticated using (public.eh_admin());

-- ---------------------------------------------------------------------
-- Listas geradas: admin e treinador registram as próprias; só o admin vê o registro.
-- Ninguém altera nem apaga.
-- ---------------------------------------------------------------------
create policy "admin ve" on public.listas_geradas for select to authenticated using (public.eh_admin());
create policy "admin e treinador registram" on public.listas_geradas for insert to authenticated
  with check (public.papel_atual() in ('admin', 'treinador') and gerado_por = auth.uid());

-- ---------------------------------------------------------------------
-- Auditoria: só o admin vê. Só o banco escreve (pelos gatilhos).
-- ---------------------------------------------------------------------
create policy "admin ve" on public.auditoria for select to authenticated using (public.eh_admin());
revoke insert, update, delete, truncate on public.auditoria from authenticated;
revoke insert, update, delete, truncate on public.listas_geradas from authenticated;
grant insert on public.listas_geradas to authenticated;
