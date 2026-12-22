-- =====================================================================
-- Etapa 9: reforço do login
-- (A verificação em duas etapas foi dispensada pelo dono: sistema interno.)
-- 1. Senha provisória: quem recebe uma precisa trocar no primeiro acesso.
-- 2. Bloqueio por tentativas: registro das senhas erradas por e-mail (só o servidor acessa).
-- =====================================================================

-- senha provisória: trocar no primeiro acesso
alter table public.perfis add column if not exists trocar_senha boolean not null default false;

create or replace function public.marcar_senha_trocada()
returns void
language sql
security definer
set search_path = ''
as $$ update public.perfis set trocar_senha = false where id = auth.uid(); $$;

-- tentativas de login (o servidor acessa com a chave secreta; ninguém mais)
create table if not exists public.tentativas_login (
  email text primary key,
  falhas int not null default 0,
  bloqueado_ate timestamptz,
  atualizado_em timestamptz not null default now()
);
alter table public.tentativas_login enable row level security;
drop policy if exists "ninguem pelo site" on public.tentativas_login;
create policy "ninguem pelo site" on public.tentativas_login for select to authenticated using (false);
revoke all on public.tentativas_login from anon, authenticated;

revoke all on function public.marcar_senha_trocada() from public, anon;
grant execute on function public.marcar_senha_trocada() to authenticated;

notify pgrst, 'reload schema';
