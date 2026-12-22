-- =====================================================================
-- Seed de DESENVOLVIMENTO. Roda a cada "supabase db reset".
-- Núcleos, turmas, preços e categorias são os reais (CLAUDE.md, seção 5).
-- Usuários e atletas são FICTÍCIOS. Nunca coloque dados reais aqui.
-- Senha de todos os usuários de teste: juventus123
-- =====================================================================

-- ---------------------------------------------------------------------
-- Usuários de teste
-- ---------------------------------------------------------------------
do $$
declare
  u record;
begin
  for u in
    select * from (values
      ('00000000-0000-4000-a000-000000000001'::uuid, 'admin@exemplo.com',      'Pessoa da secretaria', 'admin'::public.papel_usuario),
      ('00000000-0000-4000-a000-000000000002'::uuid, 'financeiro@exemplo.com', 'Pessoa do financeiro', 'financeiro'),
      ('00000000-0000-4000-a000-000000000003'::uuid, 'treinador@exemplo.com',  'Treinador A',          'treinador'),
      ('00000000-0000-4000-a000-000000000004'::uuid, 'inativo@exemplo.com',    'Usuário desativado',   'treinador')
    ) as t(id, email, nome, papel)
  loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      email_change_token_current, phone_change, phone_change_token, reauthentication_token
    ) values (
      '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt('juventus123', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', '{}', now(), now(),
      '', '', '', '', '', '', '', ''
    );
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text,
            jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
            'email', now(), now(), now());
    -- usuário para entrar: admin.teste, financeiro.teste, treinador.teste, inativo.teste
    insert into public.perfis (id, nome, papel, ativo, usuario)
    values (u.id, u.nome, u.papel, u.email <> 'inativo@exemplo.com', split_part(u.email, '@', 1) || '.teste');
  end loop;
end;
$$;

-- >>> INÍCIO DOS DADOS DE PRODUÇÃO (reais, sem nada fictício; usados por scripts/gerar-sql-producao.mjs)
-- ---------------------------------------------------------------------
-- Temporadas: cobrança de janeiro a dezembro, vencimento no dia 10
-- ---------------------------------------------------------------------
insert into public.temporadas (ano, meses_cobrados, dia_vencimento) values
  (2027, '{1,2,3,4,5,6,7,8,9,10,11,12}', 10);

-- ---------------------------------------------------------------------
-- Núcleos, turmas e preços (seção 5 + decisões da etapa 1)
-- ---------------------------------------------------------------------
insert into public.nucleos (sigla, nome, ordem) values
  ('CMB',   'Colégio Madre Bárbara',  1),
  ('CML',   'Colégio Martin Luther',  2),
  ('GA',    'Colégio Gustavo Adolfo', 3),
  ('COTEU', 'Colégio Teutônia',       4),
  ('APDL',  'APDL formativo',         5),
  ('CF',    'Competitivo feminino',   6),
  ('CPM',   'Competitivo pré mirim',  7),
  ('CM',    'Competitivo masculino',  8);

insert into public.turmas (nucleo_id, nome, naipe, ordem)
select n.id, t.nome, t.naipe::public.naipe_turma, t.ordem
from (values
  ('CMB', 'Mini manhã', 'feminino', 1), ('CMB', 'Mini baby', 'feminino', 2), ('CMB', 'Mini tarde 1', 'feminino', 3),
  ('CMB', 'Mini tarde 2', 'feminino', 4), ('CMB', 'Pré mirim', 'feminino', 5), ('CMB', 'Mirim', 'feminino', 6),
  ('CMB', 'Infantil', 'feminino', 7),
  ('CML', 'Mini baby', 'feminino', 1), ('CML', 'Mini', 'feminino', 2), ('CML', 'Mirim/infantil', 'feminino', 3),
  ('GA', 'Mini', 'feminino', 1), ('GA', 'Mirim feminino', 'feminino', 2), ('GA', 'Mirim/infantil masculino', 'masculino', 3),
  ('GA', 'Infantil/infanto feminino', 'feminino', 4),
  ('COTEU', 'Mini/mirim', 'feminino', 1),
  ('APDL', 'Mirim manhã', 'feminino', 1), ('APDL', 'Mini manhã', 'feminino', 2), ('APDL', 'Mini tarde', 'feminino', 3),
  ('CPM', 'Pré mirim', 'feminino', 1), ('CF', 'Mirim A', 'feminino', 2), ('CF', 'Mirim B', 'feminino', 3),
  ('CF', 'Infantil A (G2)', 'feminino', 4), ('CF', 'Infantil B (G1)', 'feminino', 5), ('CF', 'Infanto', 'feminino', 6),
  ('CM', 'Mirim masculino', 'masculino', 1), ('CM', 'Infantil masculino', 'masculino', 2)
) as t(sigla, nome, naipe, ordem)
join public.nucleos n on n.sigla = t.sigla;

-- Preço por núcleo
insert into public.precos (nucleo_id, temporada, valor)
select n.id, p.temporada, p.valor
from (values
  ('CMB', 2027, 185.00),
  ('CML', 2027, 125.00),
  ('GA', 2027, 145.00),
  ('COTEU', 2027, 95.00),
  ('APDL', 2027, 95.00),
  ('CF', 2027, 135.00),
  ('CPM', 2027, 95.00),
  ('CM', 2027, 95.00)
) as p(sigla, temporada, valor)
join public.nucleos n on n.sigla = p.sigla;


-- ---------------------------------------------------------------------
-- Categorias (idade que completa no ano da temporada)
-- ---------------------------------------------------------------------
insert into public.regras_categoria (nome, idade_max, ordem) values
  ('Mini', 11, 1),
  ('Pré mirim', 12, 2),
  ('Mirim', 14, 3),
  ('Infantil', 16, 4),
  ('Infanto', 19, 5);

-- ---------------------------------------------------------------------
-- Campos do cadastro
-- ---------------------------------------------------------------------
insert into public.campos_definicao (chave, rotulo, tipo, opcoes, obrigatorio, essencial, local, ordem) values
  ('nome',            'Nome completo',               'texto',    null, true,  true,  'atleta',    1),
  ('data_nascimento', 'Data de nascimento',          'data',     null, true,  true,  'atleta',    2),
  ('cpf',             'CPF',                         'cpf',      null, true,  true,  'atleta',    3),
  ('turma',           'Núcleo e turma',              'turma',    null, true,  true,  'matricula', 4),
  ('altura',          'Altura (m)',                  'numero',   null, false, false, 'atleta',    5),
  ('celular',         'Celular da atleta',           'telefone', null, false, false, 'atleta',    6),
  ('escola',          'Escola em que estuda',        'texto',    null, true,  false, 'atleta',    7),
  ('serie',           'Série',                       'texto',    null, true,  false, 'atleta',    8),
  ('turno',           'Turno escolar',               'escolha',  '["Manhã","Tarde","Noite"]', true, false, 'atleta', 9),
  ('endereco',        'Endereço',                    'texto',    null, true,  false, 'atleta',   10),
  ('clube_anterior',  'Escolinha ou clube anterior', 'texto',    null, false, false, 'atleta',   11),
  ('situacao',        'Situação',                    'escolha',  '["Ativa","Afastada","Desligada"]', true, false, 'matricula', 12),
  ('data_entrada',    'Data de entrada',             'data',     null, false, false, 'matricula', 13),
  ('posicao',         'Posição',                     'escolha',  '["Levantadora","Ponteira","Central","Oposta","Líbero"]', false, false, 'atleta', 14),
  ('mao_dominante',   'Mão dominante',               'escolha',  '["Direita","Esquerda"]', false, false, 'atleta', 15);

-- ---------------------------------------------------------------------
-- Ajustes da conciliação (usados na etapa 7)
-- ---------------------------------------------------------------------
insert into public.configuracoes (chave, valor, descricao) values
  ('conciliacao_limiar_alto',  '0.85', 'A partir desta confiança, a baixa é automática'),
  ('conciliacao_limiar_medio', '0.60', 'A partir desta confiança, vai para a fila com sugestão')
on conflict (chave) do nothing;
-- <<< FIM DOS DADOS DE PRODUÇÃO

-- Comissão técnica FICTÍCIA. A pessoa treinadora de teste tem login e está ligada a duas turmas do Competitivo feminino.
insert into public.comissao_tecnica (id, nome, funcao, celular, cpf, data_nascimento, email, perfil_id) values
  ('00000000-0000-4000-c000-000000000001', 'Pessoa treinadora', 'treinador', '(51) 99800-1001', '52998224725', '1990-05-12', 'treinador@exemplo.com', '00000000-0000-4000-a000-000000000003'),
  ('00000000-0000-4000-c000-000000000002', 'Aline Auxiliar Fictícia', 'auxiliar', '(51) 99800-1002', '11144477735', '1998-09-03', 'aline.auxiliar@exemplo.com', null),
  ('00000000-0000-4000-c000-000000000003', 'Bruno Preparador Fictício', 'preparador_fisico', '(51) 99800-1003', null, '1985-01-20', null, null);
insert into public.turma_comissao (turma_id, membro_id)
select t.id, m.id
from public.turmas t join public.nucleos n on n.id = t.nucleo_id
cross join (values ('00000000-0000-4000-c000-000000000001'::uuid), ('00000000-0000-4000-c000-000000000002'::uuid)) as m(id)
where n.sigla = 'CF' and t.nome in ('Mirim A', 'Mirim B');

-- ---------------------------------------------------------------------
-- Atletas e responsáveis FICTÍCIOS (39 atletas, 33 famílias, com irmãos)
-- ---------------------------------------------------------------------

-- Gera um CPF fictício com dígitos verificadores válidos a partir de um número
create function pg_temp.cpf_ficticio(n int) returns text language plpgsql as $$
declare
  base text := lpad(((n * 7919 + 12345) % 999999999)::text, 9, '0');
  soma int; d1 int; d2 int; i int;
begin
  soma := 0;
  for i in 1..9 loop soma := soma + substr(base, i, 1)::int * (11 - i); end loop;
  d1 := case when soma % 11 < 2 then 0 else 11 - soma % 11 end;
  soma := 0;
  for i in 1..9 loop soma := soma + substr(base, i, 1)::int * (12 - i); end loop;
  soma := soma + d1 * 2;
  d2 := case when soma % 11 < 2 then 0 else 11 - soma % 11 end;
  return base || d1 || d2;
end;
$$;

create function pg_temp.celular_ficticio(n int) returns text language sql as $$
  select '(51) 99' || lpad(((n * 37) % 1000)::text, 3, '0') || '-' || lpad(((n * 271) % 10000)::text, 4, '0');
$$;

do $$
declare
  f record;
  filho jsonb;
  v_mae uuid;
  v_pai uuid;
  v_avo uuid;
  v_atleta uuid;
  v_turma uuid;
  v_seq int := 0;
  v_fam int := 0;
  v_nome text;
  v_ano int;
begin
  for f in
    select * from (values
      ('Schneider', 'Cristiane', 'Ricardo',   'mae', '[["Laura","CF","Mirim A",2013]]'),
      ('Kunz',      'Marta',     'Rodrigo',   'mae', '[["Ana Júlia","CF","Mirim A",2013]]'),
      ('Mallmann',  'Rosane',    'Jorge',     'mae', '[["Sofia","CF","Mirim A",2014]]'),
      ('Kich',      'Patrícia',  'Fábio',     'pai', '[["Beatriz","CF","Mirim B",2014]]'),
      ('Bohnen',    'Elisa',     'Marcos',    'mae', '[["Valentina","CF","Mirim B",2014]]'),
      ('Weber',     'Simone',    'Paulo',     'pai', '[["Isadora","CF","Infantil A (G2)",2011],["Helena","CPM","Pré mirim",2015]]'),
      ('Lermen',    'Tânia',     'Jair',      'pai', '[["Giovana","CF","Infantil B (G1)",2012]]'),
      ('Eckert',    'Daniela',   'Renato',    'mae', '[["Luísa","CF","Infanto",2009]]'),
      ('Spohr',     'Juliana',   'André',     'mae', '[["Pedro","CM","Mirim masculino",2013]]'),
      ('Diehl',     'Karine',    'Gustavo',   'pai', '[["Enzo","CM","Infantil masculino",2011],["Lara","GA","Mirim feminino",2013]]'),
      ('Rech',      'Carla',     'Diego',     'mae', '[["Manuela","CMB","Mini tarde 1",2017]]'),
      ('Grave',     'Luciana',   'Fabiano',   'pai', '[["Alice","CMB","Mirim",2013]]'),
      ('Horn',      'Bianca',    'Sérgio',    'mae', '[["Cecília","CMB","Infantil",2011]]'),
      ('Dietrich',  'Mônica',    'Carlos',    'mae', '[["Rafaela","CML","Mirim/infantil",2012]]'),
      ('Fröhlich',  'Tatiane',   'Henrique',  'mae', '[["Lívia","CML","Mini",2017]]'),
      ('Heck',      'Márcia',    'Rogério',   'mae', '[["Antônia","GA","Mirim feminino",2014]]'),
      ('Wermann',   'Lisiane',   'Vítor',     'pai', '[["Davi","GA","Mirim/infantil masculino",2012]]'),
      ('Hauschild', 'Fernanda',  'Marcos',    'mae', '[["Clara","COTEU","Mini/mirim",2015],["Júlia","COTEU","Mini/mirim",2017]]'),
      ('Kerber',    'Joana',     'Leandro',   'mae', '[["Otávia","APDL","Mini manhã",2017]]'),
      ('Arnt',      'Viviane',   'Gilberto',  'mae', '[["Gabriela","APDL","Mirim manhã",2014],["Marina","APDL","Mini tarde",2016]]'),
      ('Petry',     'Sandra',    'Roberto',   'pai', '[["Heloísa","CMB","Pré mirim",2015]]'),
      ('Fontana',   'Adriana',   'Cláudio',   'pai', '[["Bianca","CMB","Mini manhã",2018]]'),
      ('Krause',    'Vera',      'Otto',      'mae', '[["Lia","CPM","Pré mirim",2015]]'),
      ('Wagner',    'Denise',    'Alberto',   'mae', '[["Carolina","CF","Infanto",2010]]'),
      ('Costa',     'Neiva',     'João',      'mae', '[["Bruno","GA","Mirim/infantil masculino",2012],["Carla","GA","Infantil/infanto feminino",2010]]'),
      ('Silva',     'Maria',     'José',      'mae', '[["Ana","CMB","Mini baby",2019]]'),
      ('Santos',    'Paula',     'Fernando',  'mae', '[["Yasmin","CML","Mini baby",2019]]'),
      ('Moraes',    'Luana',     'Tiago',     'pai', '[["Rafael","CM","Mirim masculino",2014],["Mateus","CM","Infantil masculino",2012]]'),
      ('Becker',    'Raquel',    'Eduardo',   'mae', '[["Natália","CF","Infantil A (G2)",2011]]'),
      ('Lang',      'Débora',    'Márcio',    'avo', '[["Emanuelly","CMB","Mini tarde 2",2016]]'),
      ('Ritter',    'Cíntia',    'Alexandre', 'mae', '[["Isabela","CF","Mirim B",2013]]'),
      ('Schmitt',   'Kelly',     'Leonardo',  'mae', '[["Maria Eduarda","GA","Infantil/infanto feminino",2009]]'),
      ('Hoffmann',  'Aline',     'Rafael',    'pai', '[["Sophia","CML","Mini",2016]]')
    ) as t(sobrenome, mae, pai, financeiro, filhos)
  loop
    v_fam := v_fam + 1;

    -- Mãe (a família Santos fica sem CPF da mãe, para testar o aviso)
    insert into public.responsaveis (nome, cpf, celular, email)
    values (f.mae || ' ' || f.sobrenome,
            case when f.sobrenome = 'Santos' then null else pg_temp.cpf_ficticio(1000 + v_fam) end,
            pg_temp.celular_ficticio(1000 + v_fam),
            lower(public.normalizar(f.mae)) || '.' || v_fam || '@exemplo.com')
    returning id into v_mae;

    insert into public.responsaveis (nome, cpf, celular, email)
    values (f.pai || ' ' || f.sobrenome, pg_temp.cpf_ficticio(2000 + v_fam),
            pg_temp.celular_ficticio(2000 + v_fam),
            lower(public.normalizar(f.pai)) || '.' || v_fam || '@exemplo.com')
    returning id into v_pai;

    v_avo := null;
    if f.financeiro = 'avo' then
      insert into public.responsaveis (nome, cpf, celular)
      values ('Irma ' || f.sobrenome, pg_temp.cpf_ficticio(3000 + v_fam), pg_temp.celular_ficticio(3000 + v_fam))
      returning id into v_avo;
    end if;

    for filho in select * from jsonb_array_elements(f.filhos::jsonb) loop
      v_seq := v_seq + 1;
      v_nome := (filho ->> 0) || ' ' || f.sobrenome;
      v_ano := (filho ->> 3)::int;

      select t.id into v_turma
      from public.turmas t join public.nucleos n on n.id = t.nucleo_id
      where n.sigla = filho ->> 1 and t.nome = filho ->> 2;

      insert into public.atletas (nome, cpf, data_nascimento, altura, celular, escola, serie, turno, endereco, clube_anterior)
      values (
        v_nome,
        pg_temp.cpf_ficticio(v_seq),
        make_date(v_ano, 1 + (v_seq % 12), 1 + (v_seq * 7 % 28)),
        round((1.10 + (2027 - v_ano) * 0.035 + (v_seq % 5) * 0.01)::numeric, 2),
        case when 2027 - v_ano >= 12 then pg_temp.celular_ficticio(v_seq) end,
        (array['Escola Estadual Centro', 'Colégio Municipal Norte', 'Escola São José'])[1 + v_seq % 3],
        greatest(1, least(9, 2026 - v_ano - 5)) || 'º ano',
        (array['Manhã', 'Tarde'])[1 + v_seq % 2],
        'Rua das Flores, ' || (100 + v_seq * 7) || ', Centro, Teutônia',
        case when v_seq % 4 = 0 then 'Escolinha municipal' end
      )
      returning id into v_atleta;

      insert into public.atleta_responsaveis (atleta_id, responsavel_id, parentesco, financeiro) values
        (v_atleta, v_mae, 'mae', f.financeiro = 'mae'),
        (v_atleta, v_pai, 'pai', f.financeiro = 'pai');
      if v_avo is not null then
        insert into public.atleta_responsaveis (atleta_id, responsavel_id, parentesco, financeiro)
        values (v_atleta, v_avo, 'avó', true);
      end if;

      -- Matrícula 2027 (uma afastada, uma desligada; 2 atletas ainda sem matrícula)
      if v_seq not in (21, 33) then
        insert into public.matriculas (atleta_id, temporada, turma_id, situacao, data_entrada)
        values (v_atleta, 2027, v_turma,
                case v_seq when 7 then 'afastada' when 13 then 'desligada' else 'ativa' end::public.situacao_matricula,
                '2026-12-15');
      end if;
    end loop;
  end loop;
end;
$$;

-- Descontos de exemplo
insert into public.atleta_financeiro (atleta_id, desconto_tipo, desconto_valor, desconto_motivo)
select id, 'percentual'::public.tipo_desconto, 10, 'Irmã matriculada' from public.atletas where nome = 'Helena Weber'
union all
select id, 'percentual', 100, 'Bolsa integral' from public.atletas where nome = 'Luísa Eckert'
union all
select id, 'reais_a_menos', 20, 'Combinado com a direção' from public.atletas where nome = 'Mateus Moraes';

-- O seed não deve aparecer como "alterações" no histórico
truncate public.auditoria;
