-- =====================================================================
-- Etapa 8: revisão de segurança (segunda camada além do RLS)
-- 1. Quem não está logado (papel "anon") não tem acesso direto a nenhuma tabela, visão ou função.
--    O RLS já bloqueava; aqui o acesso nem é concedido. Vale também para objetos criados depois.
-- 2. Funções só podem ser chamadas por usuários logados (cada uma ainda confere o perfil).
-- 3. As decisões da conciliação (confirmar, "não é mensalidade", desfazer) entram na auditoria.
-- =====================================================================

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema public grant execute on functions to authenticated;

-- só alterações (a importação de ~300 boletos não precisa de 300 linhas na auditoria)
drop trigger if exists boletos_auditoria on public.boletos;
create trigger boletos_auditoria after update on public.boletos
  for each row execute function public.auditar();

notify pgrst, 'reload schema';
