-- Exclusão definitiva (LGPD): depois de excluir, o nome e o CPF da atleta e da mãe
-- não podem aparecer em NENHUMA tabela. Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(4);
create function pg_temp.entrar(uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

-- procura um texto em todas as tabelas do sistema; devolve onde achou
create function pg_temp.onde_aparece(p_texto text) returns text[] language plpgsql as $$
declare t record; n int; achados text[] := '{}';
begin
  for t in select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' loop
    execute format('select count(*) from public.%I x where x::text ilike %L', t.table_name, '%' || p_texto || '%') into n;
    if n > 0 then achados := achados || t.table_name; end if;
  end loop;
  return achados;
end;
$$;

-- montagem (como o banco, sem regras): atleta, mãe, cobrança paga por boleto e por Pix, vínculo,
-- linha com problema da importação, lista gerada e histórico
create temp table ids on commit drop as
select gen_random_uuid() atleta, gen_random_uuid() mae, gen_random_uuid() cob, gen_random_uuid() cob2,
       gen_random_uuid() rel, gen_random_uuid() bol, gen_random_uuid() pag, gen_random_uuid() pag2,
       gen_random_uuid() vinc, gen_random_uuid() imp,
       (select id from public.turmas limit 1) turma, (select nucleo_id from public.turmas limit 1) nucleo;

insert into public.atletas (id, nome, cpf, data_nascimento, endereco) select atleta, 'Zuleica Quarzênio', '73184625982', '2013-04-02', 'Rua Quarzênio, 10' from ids;
insert into public.responsaveis (id, nome, cpf, celular) select mae, 'Gertrudes Quarzênio', '48291736537', '(51) 99999-0000' from ids;
insert into public.atleta_responsaveis (atleta_id, responsavel_id, parentesco, financeiro) select atleta, mae, 'mae', true from ids;
insert into public.matriculas (atleta_id, temporada, turma_id) select atleta, 2027, turma from ids;
insert into public.cobrancas (id, atleta_id, nucleo_id, competencia, vencimento, valor_tabela, valor_esperado, situacao, observacao)
  select cob, atleta, nucleo, '2027-01-01'::date, '2027-01-10'::date, 100, 100, 'paga'::public.situacao_cobranca, null from ids
  union all select cob2, atleta, nucleo, '2027-02-01', '2027-02-10', 100, 100, 'paga', 'Pix da Gertrudes Quarzênio' from ids;
insert into public.relatorios_banco (id, arquivo_nome, arquivo_hash, formato) select rel, 'relatorio.pdf', 'x', 'pdf' from ids;
insert into public.boletos (id, relatorio_id, classificacao, sacado, nosso_numero, valor, data_liquidacao, sugestao, motivo, conciliacao)
  select bol, rel, 'pago', 'GERTRUDES / ZULEICA QUARZENIO', '999-1', 100, '2027-01-08',
         jsonb_build_object('atletas', jsonb_build_array(jsonb_build_object('id', atleta, 'nome', 'Zuleica Quarzênio')),
                            'alocacoes', jsonb_build_array(jsonb_build_object('cobranca_id', cob, 'valor', 100))),
         'nenhuma atleta parecida com "ZULEICA QUARZENIO"', 'confirmada' from ids;
insert into public.pagamentos (id, origem, forma, valor, data_pagamento, boleto_id, observacao) select pag, 'boleto', 'boleto', 100, '2027-01-08', bol, null from ids;
insert into public.pagamentos (id, origem, forma, valor, data_pagamento, observacao) select pag2, 'manual', 'pix', 100, '2027-02-08', 'Pix da Gertrudes Quarzênio, mãe da Zuleica' from ids;
insert into public.pagamento_cobrancas (pagamento_id, cobranca_id, valor_alocado) select pag, cob, 100 from ids union all select pag2, cob2, 100 from ids;
insert into public.vinculos_sacado (id, sacado_normalizado) select vinc, 'GERTRUDES / ZULEICA QUARZENIO' from ids;
insert into public.vinculo_sacado_atletas (vinculo_id, atleta_id) select vinc, atleta from ids;
insert into public.importacoes_forms (id, nucleo_id, temporada, arquivo_nome, arquivo_hash) select imp, nucleo, 2027, 'respostas.xlsx', 'y' from ids;
insert into public.importacao_pendencias (importacao_id, linha, dados, problema)
  select imp, 3, jsonb_build_object('__nome', 'Zuleica Quarzênio', 'CPF:', '731.846.259-82', 'Nome da mãe:', 'Gertrudes Quarzênio', 'CPF da mãe:', '482.917.365-37'), 'Turma inexistente' from ids
  union all select imp, 4, jsonb_build_object('__nome', 'Outra Pessoa', 'CPF da mãe:', '48291736537'), 'Turma inexistente' from ids;
insert into public.listas_geradas (titulo, filtros, campos, qtd_atletas, atleta_ids)
  select 'Transporte Zuleica Quarzênio', jsonb_build_object('descricao', 'nome contém Zuleica Quarzênio'), '{nome}', 1, array[atleta] from ids;

grant select on ids to authenticated;
select ok(array_length(pg_temp.onde_aparece('quarz'), 1) >= 8, 'montagem: o nome aparece em várias tabelas');

select pg_temp.entrar('00000000-0000-4000-a000-000000000001');
select lives_ok($$select public.excluir_atleta_lgpd((select atleta from ids), 'pedido da família')$$, 'admin faz a exclusão definitiva');
reset role;

select is(pg_temp.onde_aparece('quarz'), '{}'::text[], 'o nome da atleta e da mãe não aparece em nenhuma tabela');
select is(pg_temp.onde_aparece('73184625982') || pg_temp.onde_aparece('731.846.259') || pg_temp.onde_aparece('48291736537') || pg_temp.onde_aparece('482.917.365'),
          '{}'::text[], 'o CPF da atleta e da mãe não aparece em nenhuma tabela');

select * from finish();
rollback;
