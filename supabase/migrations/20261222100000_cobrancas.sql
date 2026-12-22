-- =====================================================================
-- Etapa 7a: cobranças esperadas (mensalidades de cada mês)
-- =====================================================================

-- Data de hoje no fuso do clube
create or replace function public.hoje()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'America/Sao_Paulo')::date; $$;

-- Mensalidade com desconto (mesma regra da tela: src/lib/mensalidade.ts)
create or replace function public.aplicar_desconto(p_valor numeric, p_tipo public.tipo_desconto, p_desconto numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select greatest(0, round(case p_tipo
    when 'percentual' then p_valor * (1 - least(greatest(coalesce(p_desconto, 0), 0), 100) / 100)
    when 'reais_a_menos' then p_valor - coalesce(p_desconto, 0)
    when 'valor_combinado' then coalesce(p_desconto, 0)
    else p_valor
  end, 2));
$$;

-- ---------------------------------------------------------------------
-- gerar_cobrancas(competencia): cria a cobrança do mês para cada matrícula ATIVA
-- da temporada, com o preço do núcleo (ou da turma) e o desconto da atleta.
-- Regras:
--   * só meses cobrados da temporada; vencimento no dia configurado;
--   * núcleo sem preço ("a definir") não gera;
--   * quem entrou depois daquele mês não é cobrado por ele;
--   * mensalidade zero (bolsa integral) nasce como "isenta";
--   * gerar de novo não duplica e não muda cobranças que já existem.
-- Só admin e financeiro. Devolve quantas foram criadas, já existiam e ficaram sem preço.
-- ---------------------------------------------------------------------
create or replace function public.gerar_cobrancas(p_competencia date)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_comp date := date_trunc('month', p_competencia)::date;
  v_ano int := extract(year from p_competencia)::int;
  v_mes int := extract(month from p_competencia)::int;
  v_temp public.temporadas;
  v_criadas int := 0;
  v_existentes int := 0;
  v_sem_preco int := 0;
begin
  if not public.eh_admin_ou_financeiro() then
    raise exception 'Só a administração e o financeiro podem gerar cobranças.' using errcode = '42501';
  end if;

  select * into v_temp from public.temporadas where ano = v_ano;
  if not found then
    raise exception 'A temporada % não está cadastrada. Cadastre em Administração → Temporadas.', v_ano using errcode = 'P0001';
  end if;
  if not (v_mes = any (v_temp.meses_cobrados)) then
    return jsonb_build_object('criadas', 0, 'ja_existiam', 0, 'sem_preco', 0, 'mes_sem_cobranca', true);
  end if;

  with base as (
    select
      m.id as matricula_id, m.atleta_id, t.nucleo_id, t.id as turma_id,
      coalesce(pt.valor, pn.valor) as preco,
      f.desconto_tipo, f.desconto_valor
    from public.matriculas m
    join public.turmas t on t.id = m.turma_id
    left join public.precos pt on pt.turma_id = t.id and pt.temporada = v_ano
    left join public.precos pn on pn.nucleo_id = t.nucleo_id and pn.turma_id is null and pn.temporada = v_ano
    left join public.atleta_financeiro f on f.atleta_id = m.atleta_id
    where m.temporada = v_ano
      and m.situacao = 'ativa'
      and date_trunc('month', m.data_entrada) <= v_comp
  ),
  contagem as (
    select
      count(*) filter (where preco is null) as sem_preco,
      count(*) filter (where preco is not null and exists (
        select 1 from public.cobrancas c where c.atleta_id = base.atleta_id and c.competencia = v_comp)) as existentes
    from base
  ),
  novas as (
    insert into public.cobrancas (atleta_id, matricula_id, nucleo_id, turma_id, competencia, vencimento,
                                  valor_tabela, desconto, valor_esperado, situacao)
    select b.atleta_id, b.matricula_id, b.nucleo_id, b.turma_id, v_comp,
           make_date(v_ano, v_mes, v_temp.dia_vencimento),
           b.preco,
           b.preco - public.aplicar_desconto(b.preco, b.desconto_tipo, b.desconto_valor),
           public.aplicar_desconto(b.preco, b.desconto_tipo, b.desconto_valor),
           case when public.aplicar_desconto(b.preco, b.desconto_tipo, b.desconto_valor) = 0
                then 'isenta'::public.situacao_cobranca else 'em_aberto'::public.situacao_cobranca end
    from base b
    where b.preco is not null
    on conflict (atleta_id, competencia) do nothing
    returning 1
  )
  select (select count(*) from novas), c.existentes, c.sem_preco
  into v_criadas, v_existentes, v_sem_preco
  from contagem c;

  return jsonb_build_object('criadas', v_criadas, 'ja_existiam', v_existentes, 'sem_preco', v_sem_preco, 'mes_sem_cobranca', false);
end;
$$;

revoke all on function public.gerar_cobrancas(date) from public, anon;
grant execute on function public.gerar_cobrancas(date) to authenticated;

-- ---------------------------------------------------------------------
-- Visão das cobranças com a situação "de verdade": em aberto e vencida = em atraso.
-- security_invoker: só quem pode ver cobranças (admin e financeiro) vê alguma coisa.
-- ---------------------------------------------------------------------
create view public.vw_cobrancas
with (security_invoker = true)
as
select
  c.*,
  case when c.situacao = 'em_aberto' and c.vencimento < public.hoje() then 'em_atraso' else c.situacao::text end as situacao_atual,
  a.nome as atleta_nome,
  n.nome as nucleo_nome,
  t.nome as turma_nome
from public.cobrancas c
left join public.atletas a on a.id = c.atleta_id
left join public.nucleos n on n.id = c.nucleo_id
left join public.turmas t on t.id = c.turma_id;

create index if not exists cobrancas_atleta_idx on public.cobrancas (atleta_id, competencia desc);

-- Permissões explícitas: em alguns projetos do Supabase objetos novos não ganham
-- acesso automático. O RLS das tabelas continua valendo (treinador não vê nada).
grant select on public.vw_cobrancas to authenticated;
grant execute on function public.hoje() to authenticated;
grant execute on function public.aplicar_desconto(numeric, public.tipo_desconto, numeric) to authenticated;
