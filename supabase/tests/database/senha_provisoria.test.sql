-- Senha provisória e tentativas de login. Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(3);
create function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
update public.perfis set trocar_senha = true where id = '00000000-0000-4000-a000-000000000003';
select pg_temp.entrar('00000000-0000-4000-a000-000000000003');
select public.marcar_senha_trocada();
select throws_ok('select * from public.tentativas_login', '42501', null, 'o site não lê as tentativas de login (só o servidor)');
reset role;
select is((select trocar_senha from public.perfis where id = '00000000-0000-4000-a000-000000000003'), false, 'a pessoa marca a própria senha como trocada');
select pg_temp.entrar('00000000-0000-4000-a000-000000000001');
select throws_ok($$insert into public.tentativas_login (email) values ('x@x.com')$$, '42501', null, 'nem o admin grava tentativas pelo site');
reset role;
select * from finish();
rollback;
