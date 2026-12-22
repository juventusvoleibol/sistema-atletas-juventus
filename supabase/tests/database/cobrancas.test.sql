-- Testes da geração de cobranças (gerar_cobrancas) e da visão vw_cobrancas.
-- Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(15);

create function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

-- Ajustes de cenário (como superusuário):
-- APDL "a definir"; uma atleta entrou só em março; meses cobrados sem dezembro
update public.precos set valor = null where temporada = 2027 and turma_id is null
  and nucleo_id = (select id from public.nucleos where sigla = 'APDL');
update public.matriculas set data_entrada = '2027-03-05'
  where atleta_id = (select id from public.atletas where nome = 'Alice Grave') and temporada = 2027;
update public.temporadas set meses_cobrados = '{1,2,3,4,5,6,7,8,9,10,11}' where ano = 2027;
insert into public.atleta_financeiro (atleta_id, desconto_tipo, desconto_valor)
select id, 'percentual', 10 from public.atletas where nome = 'Lia Krause';

create temp table esperado as
select
  (select count(*) from public.matriculas m join public.turmas t on t.id = m.turma_id join public.nucleos n on n.id = t.nucleo_id
    where m.temporada = 2027 and m.situacao = 'ativa' and n.sigla <> 'APDL') as ativas_com_preco,
  (select count(*) from public.matriculas m join public.turmas t on t.id = m.turma_id join public.nucleos n on n.id = t.nucleo_id
    where m.temporada = 2027 and m.situacao = 'ativa' and n.sigla = 'APDL') as apdl;
grant select on esperado to authenticated;

-- treinador não gera
select pg_temp.entrar('00000000-0000-4000-a000-000000000003');
select throws_ok($$select public.gerar_cobrancas('2027-01-01')$$, '42501', null, 'treinador não gera cobranças');
select is((select count(*)::int from public.vw_cobrancas), 0, 'treinador não vê cobranças nem pela visão');
reset role;

-- financeiro gera janeiro
select pg_temp.entrar('00000000-0000-4000-a000-000000000002');
create temp table r1 as select public.gerar_cobrancas('2027-01-15') as r;
select is((select (r ->> 'criadas')::int from r1), (select ativas_com_preco::int - 1 from esperado), 'cria uma por matrícula ativa com preço (menos quem entrou em março)');
select is((select (r ->> 'sem_preco')::int from r1), (select apdl::int from esperado), 'núcleo "a definir" não gera e é contado');
select is((select count(*)::int from public.cobrancas c join public.matriculas m on m.id = c.matricula_id where m.situacao <> 'ativa'), 0, 'matrícula afastada ou desligada não gera');
select is((select vencimento from public.cobrancas where competencia = '2027-01-01' limit 1), '2027-01-10'::date, 'vence no dia 10');

select is((select valor_esperado from public.cobrancas c join public.atletas a on a.id = c.atleta_id where a.nome = 'Lia Krause'), 85.50::numeric, '10% de desconto sobre R$ 95,00');
select is((select situacao::text from public.cobrancas c join public.atletas a on a.id = c.atleta_id where a.nome = 'Luísa Eckert'), 'isenta', 'bolsa integral nasce isenta');
select is((select valor_esperado from public.cobrancas c join public.atletas a on a.id = c.atleta_id where a.nome = 'Mateus Moraes'), 75.00::numeric, 'R$ 20,00 a menos sobre R$ 95,00');
select is((select count(*)::int from public.cobrancas c join public.atletas a on a.id = c.atleta_id where a.nome = 'Alice Grave'), 0, 'quem entrou em março não paga janeiro');

-- gerar de novo não duplica
select is((select public.gerar_cobrancas('2027-01-01') ->> 'criadas'), '0', 'gerar de novo não cria nada');
select is((select public.gerar_cobrancas('2027-12-01') ->> 'mes_sem_cobranca'), 'true', 'mês fora dos meses cobrados não gera');

-- março: a atleta que entrou em março passa a ser cobrada
select lives_ok($$select public.gerar_cobrancas('2027-03-01')$$, 'gera março');
select is((select count(*)::int from public.cobrancas c join public.atletas a on a.id = c.atleta_id
           where a.nome = 'Alice Grave' and c.competencia = '2027-03-01'), 1, 'quem entrou em março paga a partir de março');

-- situação atual: vencida e em aberto = em atraso
select is((select situacao_atual from public.vw_cobrancas where competencia = '2027-01-01' and situacao = 'em_aberto' limit 1),
          case when public.hoje() > '2027-01-10' then 'em_atraso' else 'em_aberto' end, 'em aberto e vencida aparece como em atraso');
reset role;

select * from finish();
rollback;
