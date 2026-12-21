-- Testes da gravação da ficha (salvar_atleta) e da exclusão definitiva (LGPD).
-- Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(18);

create function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

-- Dados de apoio (lidos como superusuário)
create temp table apoio as
select
  (select id from public.turmas t where t.nome = 'Mirim A') as turma,
  (select r.cpf from public.responsaveis r where r.nome = 'Paulo Weber') as cpf_paulo,
  (select r.id from public.responsaveis r where r.nome = 'Paulo Weber') as id_paulo,
  (select count(*) from public.responsaveis) as total_resp;
grant select on apoio to authenticated;

-- ------------------------------------------------------------ admin cria atleta nova
select pg_temp.entrar('00000000-0000-4000-a000-000000000001');

create temp table criada as select public.salvar_atleta(jsonb_build_object(
  'atleta', jsonb_build_object('nome', 'Teste Nova Weber', 'cpf', '52998224725', 'data_nascimento', '2013-05-14',
                               'altura', 1.55, 'dados_extras', jsonb_build_object('uniforme', 'M')),
  'matricula', jsonb_build_object('temporada', 2027, 'turma_id', (select turma from apoio)),
  'responsaveis', jsonb_build_array(
    jsonb_build_object('nome', 'Paulo Weber', 'cpf', (select cpf_paulo from apoio), 'parentesco', 'pai', 'financeiro', true),
    jsonb_build_object('nome', 'Mãe Nova', 'cpf', '', 'parentesco', 'mae', 'financeiro', false)
  ),
  'financeiro', jsonb_build_object('desconto_tipo', 'percentual', 'desconto_valor', 10, 'desconto_motivo', 'Irmã')
)) as id;

select is((select nome from public.atletas where id = (select id from criada)), 'Teste Nova Weber', 'admin cria a atleta');
select is((select count(*)::int from public.matriculas where atleta_id = (select id from criada) and temporada = 2027), 1, 'cria a matrícula 2027');
select is((select count(*)::int from public.responsaveis), (select total_resp::int + 1 from apoio), 'reaproveita o pai pelo CPF e cria só a mãe');
select is((select responsavel_id from public.atleta_responsaveis where atleta_id = (select id from criada) and financeiro),
          (select id_paulo from apoio), 'o pai (de outros filhos) fica como responsável financeiro');
select isnt((select celular from public.responsaveis where id = (select id_paulo from apoio)), null, 'reaproveitar o pai sem celular não apaga o celular que ele já tinha');
select is((select desconto_valor from public.atleta_financeiro where atleta_id = (select id from criada)), 10.00::numeric, 'grava o desconto');

-- ------------------------------------------------------------ atualização parcial
select public.salvar_atleta(jsonb_build_object('id', (select id from criada),
  'atleta', jsonb_build_object('altura', 1.60, 'dados_extras', jsonb_build_object('camiseta', 'G'))));
select is((select altura from public.atletas where id = (select id from criada)), 1.60::numeric, 'altera só o que foi enviado');
select is((select nome from public.atletas where id = (select id from criada)), 'Teste Nova Weber', 'o resto continua igual');
select is((select dados_extras from public.atletas where id = (select id from criada)), '{"uniforme": "M", "camiseta": "G"}'::jsonb, 'campos extras antigos ficam guardados');

select throws_ok(
  format($$select public.salvar_atleta('{"id": "%s", "responsaveis": []}'::jsonb)$$, (select id from criada)),
  'P0001', null, 'sem nenhum responsável não salva');

select throws_ok(
  $$select public.salvar_atleta(jsonb_build_object('atleta', jsonb_build_object('nome', 'Dup', 'cpf', '52998224725', 'data_nascimento', '2013-01-01')))$$,
  '23505', null, 'CPF repetido não cria outra atleta');
reset role;

-- ------------------------------------------------------------ treinador e financeiro não editam
select pg_temp.entrar('00000000-0000-4000-a000-000000000003');
select throws_ok(format($$select public.salvar_atleta('{"id": "%s", "atleta": {"nome": "Hack"}}'::jsonb)$$, (select id from criada)),
  'P0002', null, 'treinador não edita a ficha');
select throws_ok(format($$select public.excluir_atleta_lgpd('%s', 'teste')$$, (select id from criada)),
  '42501', null, 'treinador não faz exclusão definitiva');
reset role;
select pg_temp.entrar('00000000-0000-4000-a000-000000000002');
select throws_ok(format($$select public.salvar_atleta('{"id": "%s", "atleta": {"nome": "Hack"}}'::jsonb)$$, (select id from criada)),
  'P0002', null, 'financeiro não edita a ficha');
reset role;

-- ------------------------------------------------------------ exclusão definitiva
select pg_temp.entrar('00000000-0000-4000-a000-000000000001');
select public.excluir_atleta_lgpd((select id from criada), 'Pedido da família (teste)');
reset role;

select is((select count(*)::int from public.atletas where id = (select id from criada)), 0, 'a atleta foi excluída');
select is((select count(*)::int from public.responsaveis where nome = 'Mãe Nova'), 0, 'a responsável só dela foi excluída');
select is((select count(*)::int from public.responsaveis where id = (select id_paulo from apoio)), 1, 'o pai de outros filhos continua');
select is(
  (select count(*)::int from public.auditoria where atleta_id = (select id from criada) and (antes is not null or (depois is not null and acao <> 'exclusao_lgpd'))),
  0, 'o histórico não guarda mais os dados pessoais');

select * from finish();
rollback;
