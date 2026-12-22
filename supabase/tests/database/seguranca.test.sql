-- Regras de segurança que valem para TODO o banco (protegem também as migrações futuras).
-- Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(9);

select is_empty($$select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity$$, 'toda tabela tem RLS ligado');
select is_empty($$select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
    and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)$$, 'toda tabela tem regras de acesso');
select is_empty($$select tablename || '.' || policyname from pg_policies
  where schemaname = 'public' and not roles @> array['authenticated']::name[]$$, 'nenhuma regra vale para quem não está logado');
select is_empty($$select tablename || '.' || policyname from pg_policies
  where schemaname = 'public' and (qual = 'true' or with_check = 'true')$$, 'nenhuma regra libera tudo');
select is_empty($$select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'v' and not coalesce(c.reloptions::text like '%security_invoker=true%', false)$$,
  'toda visão respeita as permissões de quem consulta');
select is_empty($$select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proconfig is null and p.prokind = 'f'$$, 'toda função tem search_path fixo');
select is_empty($$select table_name from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'$$,
  'quem não está logado não tem acesso a nenhuma tabela');
select is_empty($$select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')$$, 'quem não está logado não chama nenhuma função');

select is_empty($$select tablename || '.' || policyname from pg_policies
  where schemaname = 'public'
    and (coalesce(qual, '') ~ '(^|[^(])(public\.)?(eh_admin_ou_financeiro|eh_admin|usuario_ativo)\(\)' and coalesce(qual, '') !~ 'SELECT (public\.)?(eh_admin|usuario_ativo)'
      or coalesce(with_check, '') ~ '(^|[^(])(public\.)?(eh_admin_ou_financeiro|eh_admin|usuario_ativo)\(\)' and coalesce(with_check, '') !~ 'SELECT (public\.)?(eh_admin|usuario_ativo)')$$,
  'regras conferem o perfil uma vez por consulta (desempenho)');

select * from finish();
rollback;
