-- Número de cadastro compartilhado (atletas e comissão técnica). Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(6);
create function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

select is((select count(*)::int from (select codigo from public.atletas union all select codigo from public.comissao_tecnica) x),
          (select count(distinct codigo)::int from (select codigo from public.atletas union all select codigo from public.comissao_tecnica) x),
          'nenhum número se repete entre atletas e comissão');

select pg_temp.entrar('00000000-0000-4000-a000-000000000001');
create temp table ultimo on commit drop as
  select greatest((select max(codigo) from public.atletas), (select max(codigo) from public.comissao_tecnica)) as n;
insert into public.atletas (nome, cpf, data_nascimento) values ('Teste Primeira', '52998224725', '2013-05-01');
insert into public.comissao_tecnica (nome, funcao) values ('Teste Comissão', 'auxiliar');
insert into public.atletas (nome, cpf, data_nascimento, codigo) values ('Teste Segunda', '11144477735', '2013-05-01', 1);
select is((select codigo from public.atletas where nome = 'Teste Primeira'), (select n + 1 from ultimo), 'atleta nova recebe o próximo número');
select is((select codigo from public.comissao_tecnica where nome = 'Teste Comissão'), (select n + 2 from ultimo), 'comissão segue a mesma contagem');
select is((select codigo from public.atletas where nome = 'Teste Segunda'), (select n + 3 from ultimo), 'número informado à mão é ignorado');
update public.atletas set codigo = 7 where nome = 'Teste Primeira';
select is((select codigo from public.atletas where nome = 'Teste Primeira'), (select n + 1 from ultimo), 'número não pode ser trocado');
select ok((select codigo from public.vw_atletas where nome = 'Teste Primeira') is not null, 'lista de atletas mostra o número');
reset role;
select * from finish();
rollback;
