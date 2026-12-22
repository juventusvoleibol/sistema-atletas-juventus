-- Mudar o desconto recalcula as cobranças em aberto ainda não vencidas. Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(5);
create function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
select pg_temp.entrar('00000000-0000-4000-a000-000000000002');
select public.gerar_cobrancas('2027-01-01');
select public.gerar_cobrancas('2027-02-01');
reset role;
create temp view lia as select c.competencia, c.valor_esperado, c.desconto, c.situacao::text
  from public.cobrancas c join public.atletas a on a.id = c.atleta_id where a.nome = 'Lia Krause';
grant select on lia to authenticated;
-- janeiro já venceu (simulação): não deve mudar
update public.cobrancas set vencimento = '2026-12-01' where competencia = '2027-01-01'
  and atleta_id = (select id from public.atletas where nome = 'Lia Krause');

select pg_temp.entrar('00000000-0000-4000-a000-000000000001'); -- admin edita a ficha
insert into public.atleta_financeiro (atleta_id, desconto_tipo, desconto_valor, desconto_motivo)
select id, 'reais_a_menos', 9.50, 'Combinado' from public.atletas where nome = 'Lia Krause';
select is((select valor_esperado from lia where competencia = '2027-02-01'), 85.50, 'fevereiro (em aberto, a vencer) passa a ter o desconto');
select is((select desconto from lia where competencia = '2027-02-01'), 9.50, 'o desconto fica registrado na cobrança');
select is((select valor_esperado from lia where competencia = '2027-01-01'), 95.00, 'janeiro (já vencido) não muda');
update public.atleta_financeiro set desconto_tipo = 'percentual', desconto_valor = 100
where atleta_id = (select id from public.atletas where nome = 'Lia Krause');
select is((select situacao from lia where competencia = '2027-02-01'), 'isenta', 'bolsa integral deixa o mês isento');
delete from public.atleta_financeiro where atleta_id = (select id from public.atletas where nome = 'Laura Schneider');
select lives_ok($$update public.atleta_financeiro set desconto_motivo = 'x' where atleta_id = (select id from public.atletas where nome = 'Helena Weber')$$, 'mudar só o motivo não recalcula nada');
reset role;
select * from finish();
rollback;
