-- Testes da conciliação dos boletos (CLAUDE.md 9.4). Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(20);

create function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.boleto(rel uuid, sacado text, nosso text, valor numeric, venc date) returns void language sql as $$
  insert into public.boletos (relatorio_id, grupo_codigo, grupo_titulo, classificacao, sacado, nosso_numero, valor, valor_cobrado,
    vencimento, data_liquidacao, conciliacao)
  values (rel, 58, 'LIQUIDAÇÃO - VIA COMPENSAÇÃO', 'pago', sacado, nosso, valor, valor, venc, '2027-02-08', 'a_conferir');
$$;

-- cobranças de janeiro e fevereiro
select pg_temp.entrar('00000000-0000-4000-a000-000000000002');
select public.gerar_cobrancas('2027-01-01');
select public.gerar_cobrancas('2027-02-01');
reset role;

insert into public.relatorios_banco (id, arquivo_nome, arquivo_hash, formato) values ('00000000-0000-4000-b000-000000000001', 'f.pdf', 'h', 'pdf');
select pg_temp.boleto('00000000-0000-4000-b000-000000000001', 'CRISTIANE / LAURA SCHNEIDER', '1-1', 135, '2027-02-10');
select pg_temp.boleto('00000000-0000-4000-b000-000000000001', 'GUSTAVO / LARA E ENZO DIEHL', '2-1', 240, '2027-02-10');
select pg_temp.boleto('00000000-0000-4000-b000-000000000001', 'PAULO / ISADORA WEBER', '3-1', 135, '2027-01-10');
select pg_temp.boleto('00000000-0000-4000-b000-000000000001', 'MARIA / ANA SILVA', '4-1', 500, '2027-02-10');
select pg_temp.boleto('00000000-0000-4000-b000-000000000001', 'FULANO / PESSOA INEXISTENTE', '5-1', 135, '2027-02-10');
select pg_temp.boleto('00000000-0000-4000-b000-000000000001', 'NEIVA / BRUNO E CARLA', '6-1', 290, '2027-02-10');
select pg_temp.boleto('00000000-0000-4000-b000-000000000001', 'PAULA / YASMIN S', '7-1', 125, '2027-02-10');

create temp view sit as
select a.nome, c.competencia, c.situacao::text from public.cobrancas c join public.atletas a on a.id = c.atleta_id;
grant select on sit to authenticated;

-- Yasmin já pagou fevereiro por Pix antes do relatório
select pg_temp.entrar('00000000-0000-4000-a000-000000000002');
select public.registrar_pagamento_manual(c.atleta_id, array[c.id], 125, 'pix', '2026-12-20')
from public.cobrancas c join public.atletas a on a.id = c.atleta_id where a.nome = 'Yasmin Santos' and c.competencia = '2027-02-01';
reset role;

-- treinador não concilia
select pg_temp.entrar('00000000-0000-4000-a000-000000000003');
select throws_ok('select public.conciliar_boletos()', '42501', null, 'treinador não concilia');
reset role;

select pg_temp.entrar('00000000-0000-4000-a000-000000000002');
create temp table r1 as select public.conciliar_boletos() as r;
select is((select (r ->> 'automaticos')::int from r1), 3, 'três boletos com alta confiança dão baixa sozinhos');
select is((select situacao from sit where nome = 'Laura Schneider' and competencia = '2027-02-01'), 'paga', 'nome, responsável e valor batem: baixa automática');
select is((select string_agg(situacao, ',') from sit where nome in ('Lara Diehl', 'Enzo Diehl') and competencia = '2027-02-01'), 'paga,paga', 'irmãos num boleto: as duas mensalidades pagas');
select is((select situacao from sit where nome = 'Isadora Weber' and competencia = '2027-01-01'), 'paga', 'boleto atrasado dá baixa no mês do vencimento (janeiro)');
select is((select forma::text from public.pagamentos p join public.boletos b on b.id = p.boleto_id where b.nosso_numero = '1-1'), 'boleto', 'pagamento registrado como boleto');
select ok((select conciliacao = 'a_conferir' and motivo like '%diferente da mensalidade%' and sugestao -> 'atletas' -> 0 ->> 'nome' = 'Ana Silva'
  from public.boletos where nosso_numero = '4-1'), 'valor diferente: vai para a fila com a sugestão');
select ok((select conciliacao = 'a_conferir' and jsonb_array_length(sugestao -> 'atletas') = 0 from public.boletos where nosso_numero = '5-1'), 'ninguém parecido: fila sem sugestão');
select ok((select conciliacao = 'a_conferir' and jsonb_array_length(sugestao -> 'atletas') = 2 from public.boletos where nosso_numero = '6-1'), 'irmãos sem sobrenome: fila, com as duas sugeridas');
select ok((select conciliacao = 'a_conferir' and motivo like '%pagamento em dobro%' from public.boletos where nosso_numero = '7-1'), 'mês já pago por Pix: fila (possível pagamento em dobro)');

-- confirmar o boleto de R$ 500 dividido entre fevereiro e janeiro da Ana Silva
select throws_ok(format($$select public.confirmar_boleto((select id from public.boletos where nosso_numero = '4-1'), '[{"cobranca_id":"%s","valor":185}]'::jsonb)$$,
  (select c.id from public.cobrancas c join public.atletas a on a.id = c.atleta_id where a.nome = 'Ana Silva' and competencia = '2027-02-01')),
  'P0001', null, 'a soma distribuída precisa ser igual ao valor pago');
select lives_ok(format($$select public.confirmar_boleto((select id from public.boletos where nosso_numero = '4-1'),
  '[{"cobranca_id":"%s","valor":250},{"cobranca_id":"%s","valor":250}]'::jsonb, true)$$,
  (select c.id from public.cobrancas c join public.atletas a on a.id = c.atleta_id where a.nome = 'Ana Silva' and competencia = '2027-01-01'),
  (select c.id from public.cobrancas c join public.atletas a on a.id = c.atleta_id where a.nome = 'Ana Silva' and competencia = '2027-02-01')),
  'confirma um boleto cobrindo dois meses');
select is((select string_agg(situacao, ',' order by competencia) from sit where nome = 'Ana Silva'), 'paga,paga', 'os dois meses ficam pagos');
select is((select count(*)::int from public.vinculos_sacado where sacado_normalizado = 'MARIA / ANA SILVA'), 1, 'a confirmação ensina o sacado');

-- não é mensalidade
select throws_ok($$select public.marcar_nao_mensalidade((select id from public.boletos where nosso_numero = '5-1'), '')$$, 'P0001', null, 'não é mensalidade exige descrição');
select lives_ok($$select public.marcar_nao_mensalidade((select id from public.boletos where nosso_numero = '5-1'), 'Inscrição em torneio')$$, 'marca como não é mensalidade');

-- desfazer: o mês volta a ficar em aberto e o boleto não volta a dar baixa sozinho
select lives_ok($$select public.desfazer_conciliacao((select id from public.boletos where nosso_numero = '1-1'), 'Ligado à atleta errada')$$, 'desfaz uma baixa automática');
select is((select situacao from sit where nome = 'Laura Schneider' and competencia = '2027-02-01'), 'em_aberto', 'a mensalidade volta a ficar em aberto');
select public.conciliar_boletos();
select is((select conciliacao::text from public.boletos where nosso_numero = '1-1'), 'a_conferir', 'boleto desfeito não volta a dar baixa sozinho');
reset role;

-- vínculo aprendido: o mesmo sacado num relatório novo é reconhecido
insert into public.relatorios_banco (id, arquivo_nome, arquivo_hash, formato) values ('00000000-0000-4000-b000-000000000002', 'g.pdf', 'h2', 'pdf');
insert into public.boletos (relatorio_id, grupo_codigo, grupo_titulo, classificacao, sacado, nosso_numero, valor, valor_cobrado, vencimento, data_liquidacao, conciliacao)
select '00000000-0000-4000-b000-000000000002', 58, 'x', 'pago', 'MARIA / ANA SILVA', '9-9', 185, 185, '2027-02-10', '2027-02-09', 'a_conferir';
update public.cobrancas set situacao = 'em_aberto' where id in (select c.id from public.cobrancas c join public.atletas a on a.id = c.atleta_id where a.nome = 'Ana Silva' and competencia = '2027-02-01');
delete from public.pagamento_cobrancas where cobranca_id in (select c.id from public.cobrancas c join public.atletas a on a.id = c.atleta_id where a.nome = 'Ana Silva' and competencia = '2027-02-01');
select pg_temp.entrar('00000000-0000-4000-a000-000000000002');
select public.conciliar_boletos();
select ok((select conciliacao = 'automatica' and sugestao ->> 'origem' = 'vinculo' from public.boletos where nosso_numero = '9-9'), 'sacado confirmado antes é reconhecido sozinho');
reset role;

select * from finish();
rollback;
