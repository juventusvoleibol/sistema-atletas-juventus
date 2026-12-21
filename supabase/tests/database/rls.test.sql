-- Testes das permissões (RLS) por perfil.
-- Rodar com: npx supabase test db
-- Usa os usuários fictícios do seed.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);

-- Entra no banco como um usuário (simula o login)
create function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

-- Executa um comando e devolve quantas linhas ele afetou
create function pg_temp.linhas(cmd text) returns int language plpgsql as $f$
declare n int;
begin
  execute cmd;
  get diagnostics n = row_count;
  return n;
end;
$f$;

-- Alguns dados de mensalidade para testar quem vê
insert into public.cobrancas (atleta_id, nucleo_id, turma_id, competencia, vencimento, valor_tabela, valor_esperado)
select v.id, v.nucleo_id, v.turma_id, '2027-01-01', '2027-01-10', 120, 120
from public.vw_atletas v limit 3;
insert into public.listas_geradas (gerado_por, titulo, campos, qtd_atletas)
values ('00000000-0000-4000-a000-000000000001', 'Lista de teste', '{nome}', 1);

-- ---------------------------------------------------------------- visitante sem login
set local role anon;
select throws_ok('select count(*) from public.atletas', '42501', null, 'visitante sem login não lê atletas');
reset role;

-- ---------------------------------------------------------------- treinador
select pg_temp.entrar('00000000-0000-4000-a000-000000000003');
select is((select count(*)::int from public.atletas), 39, 'treinador vê todas as atletas');
select is((select count(*)::int from public.vw_atletas), 39, 'treinador vê a visão de atletas');
select is((select count(*)::int from public.responsaveis) > 0, true, 'treinador vê responsáveis');
select is((select count(*)::int from public.precos), 0, 'treinador não vê preços');
select is((select count(*)::int from public.atleta_financeiro), 0, 'treinador não vê descontos');
select is((select count(*)::int from public.cobrancas), 0, 'treinador não vê cobranças');
select is((select count(*)::int from public.listas_geradas), 0, 'treinador não vê o registro de listas');
select is((select count(*)::int from public.auditoria), 0, 'treinador não vê a auditoria');
select is(pg_temp.linhas($$update public.atletas set nome = 'Alterado'$$), 0, 'treinador não consegue editar atletas');
select throws_ok($$insert into public.nucleos (sigla, nome) values ('X', 'X')$$, '42501', null, 'treinador não cria núcleos');
select lives_ok($$insert into public.listas_geradas (gerado_por, titulo, campos, qtd_atletas) values ('00000000-0000-4000-a000-000000000003', 'Transporte', '{nome,cpf}', 10)$$, 'treinador registra a própria lista');
select throws_ok($$insert into public.listas_geradas (gerado_por, titulo, campos, qtd_atletas) values ('00000000-0000-4000-a000-000000000001', 'Falsa', '{nome}', 1)$$, '42501', null, 'treinador não registra lista em nome de outra pessoa');
reset role;

-- ---------------------------------------------------------------- financeiro
select pg_temp.entrar('00000000-0000-4000-a000-000000000002');
select is((select count(*)::int from public.atletas), 39, 'financeiro vê todas as atletas');
select is((select count(*)::int from public.precos) > 0, true, 'financeiro vê preços');
select is((select count(*)::int from public.atleta_financeiro), 3, 'financeiro vê descontos');
select is((select count(*)::int from public.cobrancas), 3, 'financeiro vê cobranças');
select lives_ok($$update public.atleta_financeiro set desconto_motivo = 'Ajuste' where true$$, 'financeiro edita descontos');
select is(pg_temp.linhas($$update public.atletas set nome = 'Alterado'$$), 0, 'financeiro não edita o cadastro das atletas');
select is(pg_temp.linhas($$update public.precos set valor = 1$$), 0, 'financeiro não altera preços');
select is((select count(*)::int from public.listas_geradas), 0, 'financeiro não vê o registro de listas');
select is((select count(*)::int from public.importacoes_forms), 0, 'financeiro não vê importações');
reset role;

-- ---------------------------------------------------------------- admin
select pg_temp.entrar('00000000-0000-4000-a000-000000000001');
select is((select count(*)::int from public.cobrancas), 3, 'admin vê cobranças');
select is((select count(*)::int from public.listas_geradas), 2, 'admin vê o registro de listas');
select is(pg_temp.linhas($$update public.atletas set altura = 1.71 where nome = 'Laura Schneider'$$), 1, 'admin edita atletas');
select is((select count(*)::int from public.auditoria where tabela = 'atletas' and acao = 'update'), 1, 'a alteração ficou na auditoria');
select is((select usuario_id from public.auditoria where tabela = 'atletas' and acao = 'update'), '00000000-0000-4000-a000-000000000001'::uuid, 'a auditoria registra quem alterou');
select throws_ok($$delete from public.auditoria$$, '42501', null, 'nem o admin apaga a auditoria');
reset role;

-- ---------------------------------------------------------------- usuário desativado
select pg_temp.entrar('00000000-0000-4000-a000-000000000004');
select is((select count(*)::int from public.atletas), 0, 'usuário desativado não vê atletas');
reset role;

-- ---------------------------------------------------------------- regras de dados
select throws_ok($$insert into public.atletas (nome, cpf, data_nascimento) values ('Teste', '12345678900', '2013-01-01')$$, '23514', null, 'CPF com dígito verificador errado é recusado');

select * from finish();
rollback;
