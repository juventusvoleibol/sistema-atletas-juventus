-- =====================================================================
-- Etapa 7c: importação do relatório de boletos do Sicoob
-- O arquivo é lido no navegador; aqui chegam os boletos já separados.
-- Todas as linhas são guardadas (pagos, baixados, cancelados, não classificados).
-- Reimportar não duplica: chave Nosso Número + data de liquidação/baixa.
-- Os pagos ficam "a conferir" até a conciliação (etapa 7d).
-- =====================================================================

create or replace function public.importar_relatorio_banco(p jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rel uuid;
  v_total int;
  v_novos int;
  v_resumo jsonb;
begin
  if not public.eh_admin_ou_financeiro() then
    raise exception 'Só a administração e o financeiro podem importar o relatório do banco.' using errcode = '42501';
  end if;
  if coalesce(p ->> 'formato', '') not in ('planilha', 'pdf') then
    raise exception 'Formato do relatório inválido.' using errcode = 'P0001';
  end if;
  v_total := jsonb_array_length(coalesce(p -> 'boletos', '[]'::jsonb));
  if v_total = 0 then
    raise exception 'O relatório não tem boletos para importar.' using errcode = 'P0001';
  end if;

  insert into public.relatorios_banco (arquivo_nome, arquivo_hash, formato, periodo_ini, periodo_fim)
  values (
    left(coalesce(p ->> 'arquivo_nome', 'relatório'), 200),
    coalesce(p ->> 'arquivo_hash', ''),
    (p ->> 'formato')::public.formato_relatorio,
    nullif(p ->> 'periodo_ini', '')::date,
    nullif(p ->> 'periodo_fim', '')::date
  )
  returning id into v_rel;

  with novos as (
    insert into public.boletos (
      relatorio_id, grupo_codigo, grupo_titulo, classificacao, sacado, nosso_numero, seu_numero,
      valor, valor_cobrado, valor_mora, valor_desconto, valor_acrescimos,
      vencimento, data_liquidacao, data_credito, data_limite, conciliacao, motivo
    )
    select
      v_rel, x.grupo_codigo, x.grupo_titulo, x.classificacao::public.classificacao_boleto, btrim(x.sacado), btrim(x.nosso_numero), nullif(btrim(x.seu_numero), ''),
      coalesce(x.valor, x.valor_cobrado), x.valor_cobrado, x.valor_mora, x.valor_desconto, x.valor_acrescimos,
      x.vencimento, x.data_liquidacao, x.data_credito, x.data_limite,
      case when x.classificacao = 'pago' then 'a_conferir'::public.estado_conciliacao else 'nao_se_aplica'::public.estado_conciliacao end,
      case when x.classificacao = 'pago' then 'Aguardando a conciliação' end
    from jsonb_to_recordset(p -> 'boletos') as x(
      grupo_codigo int, grupo_titulo text, classificacao text, sacado text, nosso_numero text, seu_numero text,
      valor numeric, valor_cobrado numeric, valor_mora numeric, valor_desconto numeric, valor_acrescimos numeric,
      vencimento date, data_liquidacao date, data_credito date, data_limite date
    )
    on conflict (nosso_numero, data_liquidacao) do nothing
    returning classificacao, coalesce(valor_cobrado, valor) as valor
  )
  select jsonb_build_object(
    'total', v_total,
    'novos', count(*),
    'repetidos', v_total - count(*),
    'por_classificacao', coalesce((
      select jsonb_object_agg(c, jsonb_build_object('quantidade', q, 'valor', s))
      from (select classificacao::text c, count(*) q, sum(valor) s from novos group by 1) t
    ), '{}'::jsonb),
    'conferencia', coalesce(p -> 'conferencia', '[]'::jsonb)
  ), count(*)
  into v_resumo, v_novos
  from novos;

  if v_novos = 0 then
    raise exception 'Todos os % boletos deste relatório já tinham sido importados. Nada foi gravado.', v_total using errcode = 'P0001';
  end if;

  update public.relatorios_banco set resumo = v_resumo where id = v_rel;
  return v_resumo || jsonb_build_object('relatorio_id', v_rel);
end;
$$;

revoke all on function public.importar_relatorio_banco(jsonb) from public, anon;
grant execute on function public.importar_relatorio_banco(jsonb) to authenticated;
grant select, insert, update, delete on public.relatorios_banco, public.boletos to authenticated;

notify pgrst, 'reload schema';
