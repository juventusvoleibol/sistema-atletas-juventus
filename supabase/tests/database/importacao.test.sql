-- Testes da importação dos formulários (importar_formularios + salvar_atleta no modo 'mesclar').
-- Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

create function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

-- Planilha fictícia: Emanuelly Lang já existe (tem avó como responsável financeira);
-- Nova Atleta é nova e tem mãe sem CPF.
create temp table plan as
select jsonb_build_object(
  'nucleo_id', (select id from public.nucleos where sigla = 'CMB'),
  'temporada', 2027, 'arquivo_nome', 'teste.csv', 'arquivo_hash', 'abc',
  'mapeamento', jsonb_build_array(jsonb_build_object('pergunta_normalizada', 'NOME DO PAI', 'destino', 'pai.nome')),
  'avisos', 1,
  'linhas', jsonb_build_array(
    jsonb_build_object('linha', 2,
      'atleta', jsonb_build_object('nome', 'Emanuelly Lang', 'cpf', (select cpf from public.atletas where nome = 'Emanuelly Lang'), 'escola', 'Escola Nova'),
      'matricula', jsonb_build_object('temporada', 2027, 'turma_id', (select t.id from public.turmas t join public.nucleos n on n.id = t.nucleo_id where n.sigla = 'CMB' and t.nome = 'Mirim')),
      'responsaveis', jsonb_build_array(jsonb_build_object('nome', 'Débora Lang', 'cpf', '', 'celular', '', 'email', '', 'parentesco', 'mae', 'financeiro', false)),
      'responsaveis_modo', 'mesclar'),
    jsonb_build_object('linha', 3,
      'atleta', jsonb_build_object('nome', 'Nova Atleta', 'cpf', '52998224725', 'data_nascimento', '2013-05-14'),
      'matricula', jsonb_build_object('temporada', 2027, 'turma_id', (select t.id from public.turmas t join public.nucleos n on n.id = t.nucleo_id where n.sigla = 'CMB' and t.nome = 'Mirim')),
      'responsaveis', jsonb_build_array(jsonb_build_object('nome', 'Mãe Sem Cpf', 'cpf', '', 'celular', '(51) 99999-0000', 'email', '', 'parentesco', 'mae', 'financeiro', true)),
      'responsaveis_modo', 'mesclar')
  ),
  'pendencias', jsonb_build_array(jsonb_build_object('linha', 4, 'dados', jsonb_build_object('Nome', 'Lara', '__nome', 'Lara Petry'), 'problema', 'Turma "Mirim C" não existe'))
) as d;
grant select on plan to authenticated;

create temp table antes as select (select count(*) from public.responsaveis) as resp, (select count(*) from public.atletas) as atl;
grant select on antes to authenticated;

-- treinador não importa
select pg_temp.entrar('00000000-0000-4000-a000-000000000003');
select throws_ok($$select public.importar_formularios((select d from plan))$$, '42501', null, 'treinador não importa');
reset role;

-- primeira importação
select pg_temp.entrar('00000000-0000-4000-a000-000000000001');
select is((select public.importar_formularios((select d from plan)) ->> 'criadas'), '1', 'cria a atleta nova');
select is((select count(*)::int from public.atletas), (select atl::int + 1 from antes), 'uma atleta a mais');
select is((select escola from public.atletas where nome = 'Emanuelly Lang'), 'Escola Nova', 'atualiza a atleta que já existia');
select ok((select count(*) from public.atleta_responsaveis ar join public.atletas a on a.id = ar.atleta_id where a.nome = 'Emanuelly Lang' and ar.parentesco = 'avó') = 1,
  'a avó cadastrada no site continua ligada');
select is((select r.nome from public.atleta_responsaveis ar join public.responsaveis r on r.id = ar.responsavel_id join public.atletas a on a.id = ar.atleta_id
           where a.nome = 'Emanuelly Lang' and ar.financeiro), 'Irma Lang', 'a planilha sem decisão não muda o responsável financeiro');
select is((select r.celular from public.atleta_responsaveis ar join public.responsaveis r on r.id = ar.responsavel_id join public.atletas a on a.id = ar.atleta_id
           where a.nome = 'Emanuelly Lang' and ar.parentesco = 'mae') is not null, true, 'a mãe sem celular na planilha mantém o celular que já tinha');
select is((select count(*)::int from public.importacao_pendencias), 1, 'a linha com problema fica separada');
select is((select count(*)::int from public.mapeamentos_forms), 1, 'a ligação das colunas fica salva');
select ok((select importacao_id is not null from public.matriculas m join public.atletas a on a.id = m.atleta_id where a.nome = 'Nova Atleta'),
  'a matrícula aponta para a importação');

-- segunda importação da MESMA planilha: não duplica nada
create temp table depois1 as select (select count(*) from public.responsaveis) as resp, (select count(*) from public.atletas) as atl,
  (select count(*) from public.atleta_responsaveis) as lig;
select is((select public.importar_formularios((select d from plan)) ->> 'atualizadas'), '2', 'reimportar só atualiza');
select is(
  (select row((select count(*) from public.responsaveis), (select count(*) from public.atletas), (select count(*) from public.atleta_responsaveis))::text),
  (select row(resp, atl, lig)::text from depois1),
  'reimportar não duplica atletas, responsáveis (mesmo sem CPF) nem ligações');

select is((select count(*)::int from public.importacao_pendencias where not resolvido), 1, 'a mesma linha com problema não aparece duas vezes');

-- tudo ou nada: uma linha com erro desfaz a importação inteira
select throws_like(
  $$select public.importar_formularios(jsonb_set((select d from plan), '{linhas,1,matricula,turma_id}', 'null'))$$,
  'Linha 3:%', 'uma linha com erro não grava nada e diz qual linha');
reset role;

select * from finish();
rollback;
