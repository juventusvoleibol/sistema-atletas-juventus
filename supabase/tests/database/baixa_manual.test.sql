-- Testes da baixa manual, desfazer, isentar/cancelar e baixa em lote.
-- Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

create function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

-- Cenário: cobranças de janeiro e fevereiro geradas pelo financeiro
select pg_temp.entrar('00000000-0000-4000-a000-000000000002');
select public.gerar_cobrancas('2027-01-01');
select public.gerar_cobrancas('2027-02-01');
reset role;

create temp table laura as
select a.id as atleta,
  (select id from public.cobrancas where atleta_id = a.id and competencia = '2027-01-01') as jan,
  (select id from public.cobrancas where atleta_id = a.id and competencia = '2027-02-01') as fev
from public.atletas a where a.nome = 'Laura Schneider';
grant select on laura to authenticated;

-- treinador não registra
select pg_temp.entrar('00000000-0000-4000-a000-000000000003');
select throws_ok($$select public.registrar_pagamento_manual((select atleta from laura), array[(select jan from laura)], 135, 'pix', '2026-12-20')$$,
  '42501', null, 'treinador não registra pagamento');
reset role;

-- financeiro registra janeiro e fevereiro num Pix só
select pg_temp.entrar('00000000-0000-4000-a000-000000000002');
create temp table pag1 as select public.registrar_pagamento_manual((select atleta from laura), array[(select jan from laura), (select fev from laura)], 270, 'pix', '2026-12-20', 'Pix dos dois meses') as id;
select is((select count(*)::int from public.cobrancas where id in ((select jan from laura), (select fev from laura)) and situacao = 'paga'), 2, 'um pagamento cobre dois meses');
select is((select sum(valor_alocado) from public.pagamento_cobrancas where pagamento_id = (select id from pag1)), 270.00::numeric, 'o valor é distribuído entre os meses');
select is((select pagamento_forma from public.vw_cobrancas where id = (select jan from laura)), 'pix', 'a visão mostra a forma do pagamento');
select throws_ok($$select public.registrar_pagamento_manual((select atleta from laura), array[(select jan from laura)], 135, 'pix', '2026-12-20')$$,
  'P0001', null, 'mês já pago não aceita outro pagamento');
select throws_ok($$select public.registrar_pagamento_manual((select atleta from laura), array[(select jan from laura)], 135, 'boleto', '2026-12-20')$$,
  'P0001', null, 'boleto não entra pela baixa manual');
select throws_ok($$select public.registrar_pagamento_manual((select atleta from laura), array[(select jan from laura)], 135, 'pix', public.hoje() + 1)$$,
  'P0001', null, 'data no futuro não é aceita');

-- desfazer
select throws_ok(format($$select public.desfazer_pagamento('%s', '')$$, (select id from pag1)), 'P0001', null, 'desfazer exige motivo');
select lives_ok(format($$select public.desfazer_pagamento('%s', 'Lançado errado')$$, (select id from pag1)), 'desfaz com motivo');
select is((select count(*)::int from public.cobrancas where id in ((select jan from laura), (select fev from laura)) and situacao = 'em_aberto'), 2, 'os meses voltam a ficar em aberto');
select ok((select desfeito_em is not null and desfeito_por = '00000000-0000-4000-a000-000000000002' from public.pagamentos where id = (select id from pag1)),
  'o pagamento fica guardado como desfeito, com quem desfez');

-- isentar e reabrir
select lives_ok(format($$select public.alterar_situacao_cobranca('%s', 'isenta', 'Bolsa de fevereiro')$$, (select fev from laura)), 'isenta um mês');
select throws_ok(format($$select public.alterar_situacao_cobranca('%s', 'cancelada', 'x')$$, (select fev from laura)), 'P0001', null, 'mês isento não pode ser cancelado direto');
select lives_ok(format($$select public.alterar_situacao_cobranca('%s', 'em_aberto', null)$$, (select fev from laura)), 'reabre o mês');

-- baixa em lote de janeiro
select ok((select public.registrar_baixa_lote(array(select id from public.cobrancas where competencia = '2027-01-01' and situacao = 'em_aberto'), 'outro', '2026-12-20', 'Pago antes do sistema')) > 30,
  'baixa em lote marca janeiro de todo mundo');
reset role;
select is((select count(*)::int from public.auditoria where tabela = 'pagamentos' and acao = 'update'), 1, 'o desfazer entra na auditoria');

select * from finish();
rollback;
