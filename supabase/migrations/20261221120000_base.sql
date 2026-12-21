-- =====================================================================
-- Base: extensões, tipos (enums) e funções de apoio
-- =====================================================================

-- Comparação de nomes por semelhança e remoção de acentos
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------
-- Tipos com valores fixos
-- ---------------------------------------------------------------------
create type public.papel_usuario as enum ('admin', 'financeiro', 'treinador');
create type public.naipe_turma as enum ('feminino', 'masculino', 'misto');
create type public.situacao_matricula as enum ('ativa', 'afastada', 'desligada');
create type public.tipo_campo as enum ('texto', 'numero', 'data', 'escolha', 'simnao', 'cpf', 'telefone', 'turma');
create type public.local_campo as enum ('atleta', 'matricula', 'extra');
create type public.tipo_desconto as enum ('percentual', 'reais_a_menos', 'valor_combinado');
create type public.situacao_cobranca as enum ('em_aberto', 'paga', 'cancelada', 'isenta');
create type public.origem_pagamento as enum ('boleto', 'manual');
create type public.forma_pagamento as enum ('boleto', 'pix', 'dinheiro', 'transferencia', 'outro');
create type public.classificacao_boleto as enum ('pago', 'baixa_prazo', 'cancelado', 'nao_classificado');
create type public.estado_conciliacao as enum ('automatica', 'a_conferir', 'confirmada', 'nao_mensalidade', 'nao_se_aplica');
create type public.formato_relatorio as enum ('planilha', 'pdf', 'cnab');

-- ---------------------------------------------------------------------
-- normalizar(texto): sem acento, maiúsculas, espaços únicos.
-- Usada na importação, na busca e na conciliação, sempre do mesmo jeito.
-- ---------------------------------------------------------------------
create or replace function public.normalizar(texto text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select nullif(
    btrim(regexp_replace(upper(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(texto, ''))), '\s+', ' ', 'g')),
    ''
  );
$$;

-- ---------------------------------------------------------------------
-- cpf_valido(cpf): 11 dígitos e dígitos verificadores corretos.
-- ---------------------------------------------------------------------
create or replace function public.cpf_valido(cpf text)
returns boolean
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  soma int;
  resto int;
  d1 int;
  d2 int;
  i int;
begin
  if cpf is null or cpf !~ '^\d{11}$' then
    return false;
  end if;
  -- CPFs com todos os dígitos iguais passam na conta, mas não existem
  if cpf ~ '^(\d)\1{10}$' then
    return false;
  end if;

  soma := 0;
  for i in 1..9 loop
    soma := soma + substr(cpf, i, 1)::int * (11 - i);
  end loop;
  resto := soma % 11;
  d1 := case when resto < 2 then 0 else 11 - resto end;

  soma := 0;
  for i in 1..10 loop
    soma := soma + substr(cpf, i, 1)::int * (12 - i);
  end loop;
  resto := soma % 11;
  d2 := case when resto < 2 then 0 else 11 - resto end;

  return d1 = substr(cpf, 10, 1)::int and d2 = substr(cpf, 11, 1)::int;
end;
$$;

-- ---------------------------------------------------------------------
-- Atualiza a coluna atualizado_em em toda alteração
-- ---------------------------------------------------------------------
create or replace function public.definir_atualizado_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

-- Ano corrente no fuso do clube
create or replace function public.ano_atual()
returns int
language sql
stable
set search_path = ''
as $$
  select extract(year from (now() at time zone 'America/Sao_Paulo'))::int;
$$;
