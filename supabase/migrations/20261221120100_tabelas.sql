-- =====================================================================
-- Tabelas do sistema (modelo aprovado na etapa 1)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Usuários e estrutura
-- ---------------------------------------------------------------------

-- Perfil de cada usuário do sistema (ligado ao login do Supabase Auth)
create table public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null check (btrim(nome) <> ''),
  papel public.papel_usuario not null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Papel do usuário logado; vazio se não houver perfil ou se estiver inativo.
-- "security definer" para poder ler perfis sem cair na própria regra de RLS.
create or replace function public.papel_atual()
returns public.papel_usuario
language sql
stable
security definer
set search_path = ''
as $$
  select p.papel from public.perfis p where p.id = auth.uid() and p.ativo;
$$;

create or replace function public.usuario_ativo()
returns boolean
language sql
stable
set search_path = ''
as $$ select public.papel_atual() is not null; $$;

create or replace function public.eh_admin()
returns boolean
language sql
stable
set search_path = ''
as $$ select coalesce(public.papel_atual() = 'admin', false); $$;

create or replace function public.eh_admin_ou_financeiro()
returns boolean
language sql
stable
set search_path = ''
as $$ select coalesce(public.papel_atual() in ('admin', 'financeiro'), false); $$;

create table public.nucleos (
  id uuid primary key default gen_random_uuid(),
  sigla text not null unique check (btrim(sigla) <> ''),
  nome text not null unique check (btrim(nome) <> ''),
  ativo boolean not null default true,
  ordem int not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.turmas (
  id uuid primary key default gen_random_uuid(),
  nucleo_id uuid not null references public.nucleos (id) on delete restrict,
  nome text not null check (btrim(nome) <> ''),
  naipe public.naipe_turma not null default 'feminino',
  ativo boolean not null default true,
  ordem int not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (nucleo_id, nome),
  unique (id, nucleo_id) -- permite garantir, em precos, que a turma é do núcleo
);

-- Treinadores de cada turma (uma turma pode ter vários)
create table public.turma_treinadores (
  turma_id uuid not null references public.turmas (id) on delete cascade,
  perfil_id uuid not null references public.perfis (id) on delete cascade,
  primary key (turma_id, perfil_id)
);
create index turma_treinadores_perfil_idx on public.turma_treinadores (perfil_id);

-- Temporada = ano de preços. Guarda quais meses são cobrados e o dia de vencimento.
create table public.temporadas (
  ano int primary key check (ano between 2020 and 2100),
  meses_cobrados smallint[] not null default '{1,2,3,4,5,6,7,8,9,10,11,12}'
    check (meses_cobrados <@ '{1,2,3,4,5,6,7,8,9,10,11,12}'::smallint[] and cardinality(meses_cobrados) > 0),
  dia_vencimento smallint not null default 10 check (dia_vencimento between 1 and 28),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Preço por núcleo e temporada, com exceção opcional por turma.
-- valor vazio = "a definir" (não gera cobrança).
create table public.precos (
  id uuid primary key default gen_random_uuid(),
  nucleo_id uuid not null references public.nucleos (id) on delete cascade,
  turma_id uuid,
  temporada int not null references public.temporadas (ano) on delete restrict,
  valor numeric(10, 2) check (valor >= 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  foreign key (turma_id, nucleo_id) references public.turmas (id, nucleo_id) on delete cascade
);
create unique index precos_nucleo_temporada_uk on public.precos (nucleo_id, temporada) where turma_id is null;
create unique index precos_turma_temporada_uk on public.precos (turma_id, temporada) where turma_id is not null;

-- Categoria por idade: a atleta fica na primeira regra (por idade_max) que a comporta.
-- Idade = idade que completa no ano da temporada.
create table public.regras_categoria (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (btrim(nome) <> ''),
  idade_max smallint not null unique check (idade_max between 1 and 99),
  ordem int not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Ajustes gerais (ex.: limiares da conciliação)
create table public.configuracoes (
  chave text primary key,
  valor jsonb not null,
  descricao text,
  atualizado_em timestamptz not null default now()
);

-- Definição dos campos do cadastro (essenciais, padrão e criados pelo admin)
create table public.campos_definicao (
  id uuid primary key default gen_random_uuid(),
  chave text not null unique check (chave ~ '^[a-z][a-z0-9_]*$'),
  rotulo text not null check (btrim(rotulo) <> ''),
  tipo public.tipo_campo not null,
  opcoes jsonb check (opcoes is null or jsonb_typeof(opcoes) = 'array'),
  obrigatorio boolean not null default false,
  ativo boolean not null default true,
  essencial boolean not null default false,
  local public.local_campo not null default 'extra',
  ordem int not null default 0,
  nucleos_ids uuid[], -- vazio = vale para todos os núcleos
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (not essencial or (ativo and obrigatorio)),
  check (tipo <> 'escolha' or jsonb_array_length(coalesce(opcoes, '[]'::jsonb)) > 0)
);

-- ---------------------------------------------------------------------
-- 2. Cadastro
-- ---------------------------------------------------------------------

create table public.atletas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (btrim(nome) <> ''),
  nome_normalizado text generated always as (public.normalizar(nome)) stored,
  cpf text not null unique check (public.cpf_valido(cpf)),
  data_nascimento date not null check (data_nascimento > '1950-01-01'),
  categoria_manual_id uuid references public.regras_categoria (id) on delete set null,
  altura numeric(3, 2) check (altura between 0.50 and 2.50),
  celular text,
  escola text,
  serie text,
  turno text,
  endereco text,
  clube_anterior text,
  posicao text,
  mao_dominante text,
  dados_extras jsonb not null default '{}'::jsonb check (jsonb_typeof(dados_extras) = 'object'),
  criado_por uuid default auth.uid() references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index atletas_nome_trgm_idx on public.atletas using gin (nome_normalizado extensions.gin_trgm_ops);

-- Matrícula: uma por atleta por temporada. Guarda a turma e a situação daquele ano.
create table public.matriculas (
  id uuid primary key default gen_random_uuid(),
  atleta_id uuid not null references public.atletas (id) on delete cascade,
  temporada int not null references public.temporadas (ano) on delete restrict,
  turma_id uuid not null references public.turmas (id) on delete restrict,
  situacao public.situacao_matricula not null default 'ativa',
  data_entrada date not null default (now() at time zone 'America/Sao_Paulo')::date,
  importacao_id uuid, -- ligada a importacoes_forms mais abaixo
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (atleta_id, temporada)
);
create index matriculas_temporada_turma_idx on public.matriculas (temporada, turma_id);

-- Desconto ou bolsa. Separado de "atletas" para o treinador não ver (RLS é por linha).
create table public.atleta_financeiro (
  atleta_id uuid primary key references public.atletas (id) on delete cascade,
  desconto_tipo public.tipo_desconto,
  desconto_valor numeric(10, 2) check (desconto_valor >= 0),
  desconto_motivo text,
  atualizado_em timestamptz not null default now(),
  check ((desconto_tipo is null) = (desconto_valor is null)),
  check (desconto_tipo is distinct from 'percentual' or desconto_valor <= 100)
);

create table public.responsaveis (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (btrim(nome) <> ''),
  nome_normalizado text generated always as (public.normalizar(nome)) stored,
  cpf text unique check (cpf is null or public.cpf_valido(cpf)),
  celular text,
  email text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index responsaveis_nome_trgm_idx on public.responsaveis using gin (nome_normalizado extensions.gin_trgm_ops);

-- Ligação atleta ↔ responsável. Irmãos apontam para o mesmo responsável.
create table public.atleta_responsaveis (
  atleta_id uuid not null references public.atletas (id) on delete cascade,
  responsavel_id uuid not null references public.responsaveis (id) on delete cascade,
  parentesco text not null check (parentesco = lower(btrim(parentesco)) and parentesco <> ''),
  financeiro boolean not null default false,
  criado_em timestamptz not null default now(),
  primary key (atleta_id, responsavel_id)
);
create index atleta_responsaveis_resp_idx on public.atleta_responsaveis (responsavel_id);
-- no máximo um responsável financeiro por atleta
create unique index atleta_responsaveis_um_financeiro_uk on public.atleta_responsaveis (atleta_id) where financeiro;
-- no máximo um pai e uma mãe por atleta (facilita a reimportação)
create unique index atleta_responsaveis_pai_mae_uk on public.atleta_responsaveis (atleta_id, parentesco) where parentesco in ('pai', 'mae');

-- ---------------------------------------------------------------------
-- 3. Importação dos formulários do Google
-- ---------------------------------------------------------------------

create table public.importacoes_forms (
  id uuid primary key default gen_random_uuid(),
  nucleo_id uuid not null references public.nucleos (id) on delete restrict,
  temporada int not null references public.temporadas (ano) on delete restrict,
  arquivo_nome text not null,
  arquivo_hash text not null,
  criado_por uuid default auth.uid() references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  resumo jsonb not null default '{}'::jsonb
);
create index importacoes_forms_hash_idx on public.importacoes_forms (arquivo_hash);

alter table public.matriculas
  add constraint matriculas_importacao_fk foreign key (importacao_id)
  references public.importacoes_forms (id) on delete set null;

-- Ligação das colunas, salva por núcleo
create table public.mapeamentos_forms (
  id uuid primary key default gen_random_uuid(),
  nucleo_id uuid not null references public.nucleos (id) on delete cascade,
  pergunta_normalizada text not null,
  destino text not null,
  atualizado_em timestamptz not null default now(),
  unique (nucleo_id, pergunta_normalizada)
);

create table public.importacao_pendencias (
  id uuid primary key default gen_random_uuid(),
  importacao_id uuid not null references public.importacoes_forms (id) on delete cascade,
  linha int not null,
  dados jsonb not null,
  problema text not null,
  bloqueante boolean not null default true,
  resolvido boolean not null default false,
  resolvido_por uuid references public.perfis (id) on delete set null,
  resolvido_em timestamptz
);
create index importacao_pendencias_imp_idx on public.importacao_pendencias (importacao_id);

-- ---------------------------------------------------------------------
-- 4. Mensalidades
-- ---------------------------------------------------------------------

-- Cobrança esperada: uma por atleta por mês. O valor fica gravado ao gerar.
-- atleta_id pode ficar vazio após exclusão definitiva (LGPD): os valores continuam.
create table public.cobrancas (
  id uuid primary key default gen_random_uuid(),
  atleta_id uuid references public.atletas (id) on delete set null,
  matricula_id uuid references public.matriculas (id) on delete set null,
  nucleo_id uuid not null references public.nucleos (id) on delete restrict,
  turma_id uuid references public.turmas (id) on delete set null,
  competencia date not null check (extract(day from competencia) = 1),
  vencimento date not null,
  valor_tabela numeric(10, 2) not null check (valor_tabela >= 0),
  desconto numeric(10, 2) not null default 0 check (desconto >= 0),
  valor_esperado numeric(10, 2) not null check (valor_esperado >= 0),
  situacao public.situacao_cobranca not null default 'em_aberto',
  observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (atleta_id, competencia)
);
create index cobrancas_competencia_situacao_idx on public.cobrancas (competencia, situacao);

create table public.relatorios_banco (
  id uuid primary key default gen_random_uuid(),
  arquivo_nome text not null,
  arquivo_hash text not null,
  formato public.formato_relatorio not null,
  periodo_ini date,
  periodo_fim date,
  importado_por uuid default auth.uid() references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  resumo jsonb not null default '{}'::jsonb
);
create index relatorios_banco_hash_idx on public.relatorios_banco (arquivo_hash);

-- Todas as linhas dos relatórios do banco (pagos, baixados, cancelados...)
create table public.boletos (
  id uuid primary key default gen_random_uuid(),
  relatorio_id uuid not null references public.relatorios_banco (id) on delete restrict,
  grupo_codigo int,
  grupo_titulo text,
  classificacao public.classificacao_boleto not null,
  sacado text not null,
  sacado_normalizado text generated always as (public.normalizar(sacado)) stored,
  nosso_numero text not null,
  seu_numero text,
  valor numeric(10, 2) not null,
  valor_cobrado numeric(10, 2),
  valor_mora numeric(10, 2),
  valor_desconto numeric(10, 2),
  valor_acrescimos numeric(10, 2),
  vencimento date,
  data_liquidacao date not null,
  data_credito date,
  data_limite date,
  conciliacao public.estado_conciliacao not null default 'nao_se_aplica',
  confianca numeric(4, 3) check (confianca between 0 and 1),
  sugestao jsonb,
  motivo text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (nosso_numero, data_liquidacao) -- reimportar não duplica
);
create index boletos_relatorio_idx on public.boletos (relatorio_id);
create index boletos_conciliacao_idx on public.boletos (conciliacao) where conciliacao = 'a_conferir';
create index boletos_sacado_idx on public.boletos (sacado_normalizado);

-- Dinheiro recebido (boleto ou manual). Desfazer marca, não apaga.
create table public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  origem public.origem_pagamento not null,
  forma public.forma_pagamento not null,
  valor numeric(10, 2) not null check (valor > 0),
  data_pagamento date not null,
  observacao text,
  boleto_id uuid unique references public.boletos (id) on delete restrict,
  registrado_por uuid default auth.uid() references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  desfeito_em timestamptz,
  desfeito_por uuid references public.perfis (id) on delete set null,
  desfeito_motivo text,
  check ((origem = 'boleto') = (boleto_id is not null)),
  check ((desfeito_em is null) = (desfeito_por is null))
);
create index pagamentos_data_idx on public.pagamentos (data_pagamento);

-- Um pagamento pode cobrir várias cobranças (irmãos, vários meses)
create table public.pagamento_cobrancas (
  pagamento_id uuid not null references public.pagamentos (id) on delete cascade,
  cobranca_id uuid not null references public.cobrancas (id) on delete restrict,
  valor_alocado numeric(10, 2) not null check (valor_alocado >= 0),
  primary key (pagamento_id, cobranca_id)
);
create index pagamento_cobrancas_cobranca_idx on public.pagamento_cobrancas (cobranca_id);

-- O que o sistema "aprendeu": este sacado paga por esta(s) atleta(s)
create table public.vinculos_sacado (
  id uuid primary key default gen_random_uuid(),
  sacado_normalizado text not null unique,
  confirmado_por uuid default auth.uid() references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now()
);

create table public.vinculo_sacado_atletas (
  vinculo_id uuid not null references public.vinculos_sacado (id) on delete cascade,
  atleta_id uuid not null references public.atletas (id) on delete cascade,
  primary key (vinculo_id, atleta_id)
);
create index vinculo_sacado_atletas_atleta_idx on public.vinculo_sacado_atletas (atleta_id);

-- ---------------------------------------------------------------------
-- 5. Registros
-- ---------------------------------------------------------------------

create table public.listas_geradas (
  id uuid primary key default gen_random_uuid(),
  gerado_por uuid default auth.uid() references public.perfis (id) on delete set null,
  gerado_em timestamptz not null default now(),
  titulo text not null,
  filtros jsonb not null default '{}'::jsonb,
  campos text[] not null,
  qtd_atletas int not null check (qtd_atletas >= 0),
  atleta_ids uuid[] not null default '{}'
);
create index listas_geradas_data_idx on public.listas_geradas (gerado_em desc);

-- ---------------------------------------------------------------------
-- Gatilhos de atualizado_em
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'perfis', 'nucleos', 'turmas', 'temporadas', 'precos', 'regras_categoria', 'configuracoes',
    'campos_definicao', 'atletas', 'matriculas', 'atleta_financeiro', 'responsaveis',
    'mapeamentos_forms', 'cobrancas', 'boletos'
  ] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.definir_atualizado_em()',
      t || '_atualizado_em', t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- Categoria e visão das atletas
-- ---------------------------------------------------------------------

-- Categoria calculada pela idade que a atleta completa no ano da temporada
create or replace function public.categoria_calculada(nascimento date, temporada int)
returns uuid
language sql
stable
set search_path = ''
as $$
  select r.id
  from public.regras_categoria r
  where temporada - extract(year from nascimento)::int <= r.idade_max
  order by r.idade_max
  limit 1;
$$;

-- Visão usada nas telas: atleta + matrícula mais recente + categoria + responsável financeiro.
-- security_invoker: respeita o RLS de quem consulta.
create view public.vw_atletas
with (security_invoker = true)
as
select
  a.id,
  a.nome,
  a.nome_normalizado,
  a.cpf,
  a.data_nascimento,
  m.id as matricula_id,
  m.temporada,
  m.situacao,
  t.id as turma_id,
  t.nome as turma_nome,
  t.naipe,
  n.id as nucleo_id,
  n.nome as nucleo_nome,
  n.sigla as nucleo_sigla,
  coalesce(a.categoria_manual_id, public.categoria_calculada(a.data_nascimento, coalesce(m.temporada, public.ano_atual()))) as categoria_id,
  rc.nome as categoria_nome,
  (a.categoria_manual_id is not null) as categoria_manual,
  rf.id as resp_financeiro_id,
  rf.nome as resp_financeiro_nome,
  arf.parentesco as resp_financeiro_parentesco,
  rf.celular as resp_financeiro_celular
from public.atletas a
left join lateral (
  select mm.* from public.matriculas mm
  where mm.atleta_id = a.id
  order by mm.temporada desc
  limit 1
) m on true
left join public.turmas t on t.id = m.turma_id
left join public.nucleos n on n.id = t.nucleo_id
left join public.regras_categoria rc
  on rc.id = coalesce(a.categoria_manual_id, public.categoria_calculada(a.data_nascimento, coalesce(m.temporada, public.ano_atual())))
left join public.atleta_responsaveis arf on arf.atleta_id = a.id and arf.financeiro
left join public.responsaveis rf on rf.id = arf.responsavel_id;
