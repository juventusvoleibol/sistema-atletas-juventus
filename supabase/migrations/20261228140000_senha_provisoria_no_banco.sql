-- =====================================================================
-- Senha provisória (auditoria independente, achado M2).
-- Enquanto a senha provisória não for trocada, a pessoa não tem perfil para o banco:
-- não vê nem altera nada (só o próprio perfil, para a tela de troca saber o que pedir).
-- A troca só é marcada pelo servidor, depois de a senha mudar de fato.
-- =====================================================================
create or replace function public.papel_atual()
returns public.papel_usuario
language sql
stable
security definer
set search_path = ''
as $$
  select p.papel from public.perfis p where p.id = auth.uid() and p.ativo and not p.trocar_senha;
$$;

-- o site não marca mais a própria senha como trocada (dava para marcar sem trocar)
drop function if exists public.marcar_senha_trocada();

-- o servidor (chave secreta) marca a troca depois de a senha mudar
grant update (trocar_senha) on public.perfis to service_role;
