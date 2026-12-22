-- =====================================================================
-- Permissões explícitas para o servidor (chave secreta, papel "service_role").
-- No projeto da nuvem, tabelas novas não ganham acesso automático: sem isto, o login por
-- usuário não acha o e-mail (lê "perfis") e o bloqueio por tentativas não funciona
-- (lê e grava "tentativas_login"). O site (navegador) continua sem acesso a "tentativas_login".
-- =====================================================================
grant usage on schema public to service_role;
grant select on public.perfis to service_role;
grant select, insert, update, delete on public.tentativas_login to service_role;

notify pgrst, 'reload schema';
