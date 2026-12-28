-- Senha provisória e tentativas de login. Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(6);
create function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
update public.perfis set trocar_senha = true where id = '00000000-0000-4000-a000-000000000003';
select pg_temp.entrar('00000000-0000-4000-a000-000000000003');
select is((select count(*)::int from public.atletas), 0, 'com a senha provisória ainda não trocada, não vê nenhuma atleta');
select is((select count(*)::int from public.perfis), 1, 'vê só o próprio perfil (para a tela de troca)');
select throws_ok('select public.marcar_senha_trocada()', '42883', null, 'não existe mais o atalho para marcar a senha como trocada');
select throws_ok('select * from public.tentativas_login', '42501', null, 'o site não lê as tentativas de login (só o servidor)');
reset role;
update public.perfis set trocar_senha = false where id = '00000000-0000-4000-a000-000000000003';
select pg_temp.entrar('00000000-0000-4000-a000-000000000003');
select ok((select count(*) from public.atletas) > 0, 'depois de trocar a senha, volta a ver as atletas');
reset role;
select pg_temp.entrar('00000000-0000-4000-a000-000000000001');
select throws_ok($$insert into public.tentativas_login (chave) values ('x@x.com')$$, '42501', null, 'nem o admin grava tentativas pelo site');
reset role;
select * from finish();
rollback;
