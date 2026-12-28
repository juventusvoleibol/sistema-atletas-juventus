-- Gera as cobranças dos meses pagos pelos boletos antes de conciliar. Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(6);
create function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
insert into public.relatorios_banco (id, arquivo_nome, arquivo_hash, formato) values ('00000000-0000-4000-b000-000000000001', 'f.pdf', 'h', 'pdf');
insert into public.boletos (relatorio_id, grupo_codigo, grupo_titulo, classificacao, sacado, nosso_numero, valor, valor_cobrado, vencimento, data_liquidacao, conciliacao) values
  ('00000000-0000-4000-b000-000000000001', 58, 'x', 'pago', 'PAULO / ISADORA WEBER', '1-1', 135, 137.7, '2027-01-10', '2027-02-03', 'a_conferir'),
  ('00000000-0000-4000-b000-000000000001', 58, 'x', 'pago', 'MARIA / ANA SILVA', '2-1', 185, 185, '2027-02-10', '2027-02-05', 'a_conferir'),
  ('00000000-0000-4000-b000-000000000001', 58, 'x', 'pago', 'MARIA / ANA SILVA', '3-1', 185, 185, '2026-11-10', '2027-02-05', 'a_conferir');

select pg_temp.entrar('00000000-0000-4000-a000-000000000003');
select throws_ok('select public.gerar_meses_dos_boletos()', '42501', null, 'treinador não gera');
reset role;

select pg_temp.entrar('00000000-0000-4000-a000-000000000002');
create temp table r as select public.gerar_meses_dos_boletos() as r;
select is((select jsonb_array_length(r -> 'gerados') from r), 2, 'gera janeiro e fevereiro, que os boletos pagam');
select is((select r -> 'fora_da_temporada' ->> 0 from r), '2026-11-01', 'novembro de 2026 fica de fora (sem temporada)');
select public.conciliar_boletos();
select is((select c.situacao::text from public.cobrancas c join public.atletas a on a.id = c.atleta_id where a.nome = 'Isadora Weber' and c.competencia = '2027-01-01'),
  'paga', 'o boleto de janeiro dá baixa em janeiro');
select is((select jsonb_array_length(public.gerar_meses_dos_boletos() -> 'gerados')), 0, 'rodar de novo não gera nada (meses já existem)');
-- mês com só uma parte das cobranças: as que faltam também são geradas (problema achado no juventus-dev)
reset role;
delete from public.cobrancas where competencia = '2027-02-01'
  and not exists (select 1 from public.pagamento_cobrancas pc where pc.cobranca_id = cobrancas.id);
insert into public.boletos (relatorio_id, grupo_codigo, grupo_titulo, classificacao, sacado, nosso_numero, valor, vencimento, data_liquidacao, conciliacao)
  values ('00000000-0000-4000-b000-000000000001', 58, 'x', 'pago', 'PAULO / ISADORA WEBER', '4-1', 135, '2027-02-10', '2027-02-08', 'a_conferir');
select pg_temp.entrar('00000000-0000-4000-a000-000000000002');
create temp table r2 as select public.gerar_meses_dos_boletos() as r;
select ok((select (r -> 'gerados' -> 0 ->> 'criadas')::int from r2) > 0, 'mês que já tinha algumas cobranças ganha as que faltam');
reset role;
select * from finish();
rollback;
