-- Permissões da comissão técnica. Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(6);
create function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

select pg_temp.entrar('00000000-0000-4000-a000-000000000003');
select ok((select count(*) from public.comissao_tecnica) >= 3, 'treinador vê a comissão (usa nas listas)');
select is((select count(*)::int from public.turma_comissao tc join public.comissao_tecnica c on c.id = tc.membro_id where c.perfil_id = auth.uid()), 2, 'treinador vê as próprias turmas');
select throws_ok($$insert into public.comissao_tecnica (nome) values ('X')$$, '42501', null, 'treinador não cadastra');
reset role;

select pg_temp.entrar('00000000-0000-4000-a000-000000000002');
select throws_ok($$insert into public.comissao_tecnica (nome) values ('X')$$, '42501', null, 'financeiro não cadastra');
reset role;

select pg_temp.entrar('00000000-0000-4000-a000-000000000001');
select lives_ok($$insert into public.comissao_tecnica (nome, funcao, cpf) values ('Nova Pessoa', 'auxiliar', '39053344705')$$, 'admin cadastra');
select throws_ok($$insert into public.comissao_tecnica (nome, cpf) values ('Outra', '12345678900')$$, '23514', null, 'CPF inválido é recusado pelo banco');
reset role;
select * from finish();
rollback;
