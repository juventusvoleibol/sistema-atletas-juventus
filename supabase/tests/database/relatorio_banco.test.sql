-- Testes da importação do relatório do Sicoob. Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(9);

create function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

create temp table rel as select jsonb_build_object(
  'arquivo_nome', 'ficticio.xlsx', 'arquivo_hash', 'abc', 'formato', 'planilha', 'periodo_ini', '2027-02-01', 'periodo_fim', '2027-02-15',
  'boletos', jsonb_build_array(
    jsonb_build_object('grupo_codigo', 58, 'grupo_titulo', 'LIQUIDAÇÃO - VIA COMPENSAÇÃO', 'classificacao', 'pago', 'sacado', 'MARIA / ANA SILVA',
      'nosso_numero', '702-0', 'seu_numero', 'VOLEIBOL-02', 'valor', 185, 'valor_cobrado', 185, 'vencimento', '2027-02-10', 'data_liquidacao', '2027-02-05'),
    jsonb_build_object('grupo_codigo', 11, 'grupo_titulo', 'BAIXA POR DECURSO DE PRAZO', 'classificacao', 'baixa_prazo', 'sacado', 'ELISA / VALENTINA BOHNEN',
      'nosso_numero', '690-3', 'valor', 135, 'vencimento', '2027-01-10', 'data_liquidacao', '2027-02-12'),
    jsonb_build_object('grupo_codigo', 82, 'grupo_titulo', 'BAIXA - PEDIDO CEDENTE', 'classificacao', 'cancelado', 'sacado', 'TIAGO / MATEUS MORAES',
      'nosso_numero', '695-4', 'valor', 95, 'vencimento', '2027-03-10', 'data_liquidacao', '2027-02-11')
  )) as p;
grant select on rel to authenticated;

select pg_temp.entrar('00000000-0000-4000-a000-000000000003');
select throws_ok($$select public.importar_relatorio_banco((select p from rel))$$, '42501', null, 'treinador não importa');
select is((select count(*)::int from public.boletos), 0, 'treinador não vê boletos');
reset role;

select pg_temp.entrar('00000000-0000-4000-a000-000000000002');
create temp table r1 as select public.importar_relatorio_banco((select p from rel)) as r;
select is((select (r ->> 'novos')::int from r1), 3, 'grava todas as linhas');
select is((select conciliacao::text from public.boletos where nosso_numero = '702-0'), 'a_conferir', 'pago fica a conferir');
select is((select conciliacao::text from public.boletos where nosso_numero = '690-3'), 'nao_se_aplica', 'baixado por prazo não entra na conferência');
select is((select count(*)::int from public.cobrancas where situacao = 'paga'), 0, 'importar não dá baixa em nenhuma cobrança');
select throws_ok($$select public.importar_relatorio_banco((select p from rel))$$, 'P0001', null, 'reimportar o mesmo relatório não grava nada');
select is((select count(*)::int from public.relatorios_banco), 1, 'reimportação recusada não deixa registro');
select is((select count(*)::int from public.boletos), 3, 'nada duplicado');
reset role;

select * from finish();
rollback;
