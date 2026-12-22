-- =====================================================================
-- Ajuste da etapa 7d: antes de conciliar, gera as cobranças dos meses que os boletos pagos
-- (pelo vencimento) estão pagando e que ainda não foram gerados. Assim o boleto dá baixa
-- no mês certo, mesmo que ninguém tenha clicado em "Gerar cobranças" daquele mês.
-- Só gera meses que ainda não têm nenhuma cobrança; meses fora da temporada ficam de fora.
-- =====================================================================
create or replace function public.gerar_meses_dos_boletos()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_mes date;
  v_r jsonb;
  v_gerados jsonb := '[]'::jsonb;
  v_fora jsonb := '[]'::jsonb;
begin
  if not public.eh_admin_ou_financeiro() then
    raise exception 'Só a administração e o financeiro podem gerar cobranças.' using errcode = '42501';
  end if;
  for v_mes in
    select distinct date_trunc('month', b.vencimento)::date
    from public.boletos b
    where b.conciliacao = 'a_conferir' and b.classificacao = 'pago' and b.vencimento is not null
      and not exists (select 1 from public.cobrancas c where c.competencia = date_trunc('month', b.vencimento)::date)
    order by 1
  loop
    if not exists (select 1 from public.temporadas t where t.ano = extract(year from v_mes)::int) then
      v_fora := v_fora || to_jsonb(v_mes);
      continue;
    end if;
    v_r := public.gerar_cobrancas(v_mes);
    if (v_r ->> 'mes_sem_cobranca')::boolean then
      v_fora := v_fora || to_jsonb(v_mes);
    else
      v_gerados := v_gerados || jsonb_build_object('competencia', v_mes, 'criadas', (v_r ->> 'criadas')::int);
    end if;
  end loop;
  return jsonb_build_object('gerados', v_gerados, 'fora_da_temporada', v_fora);
end;
$$;

revoke all on function public.gerar_meses_dos_boletos() from public, anon;
grant execute on function public.gerar_meses_dos_boletos() to authenticated;

notify pgrst, 'reload schema';
