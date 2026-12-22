-- =====================================================================
-- Ajuste (pedido do dono): ao mudar o desconto de uma atleta, as cobranças dela
-- EM ABERTO e AINDA NÃO VENCIDAS passam a ter o valor com o desconto novo.
-- Cobranças vencidas, pagas, isentas ou canceladas não mudam (desconto novo não mexe em dívida antiga).
-- Se o valor novo for zero (bolsa integral), a cobrança fica isenta, como na geração.
-- =====================================================================
create or replace function public.recalcular_cobrancas_desconto()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_atleta uuid := coalesce(new.atleta_id, old.atleta_id);
  v_tipo public.tipo_desconto := case when tg_op = 'DELETE' then null else new.desconto_tipo end;
  v_valor numeric := case when tg_op = 'DELETE' then null else new.desconto_valor end;
begin
  if tg_op = 'UPDATE' and new.desconto_tipo is not distinct from old.desconto_tipo
     and new.desconto_valor is not distinct from old.desconto_valor then
    return new;
  end if;
  update public.cobrancas c
  set valor_esperado = public.aplicar_desconto(c.valor_tabela, v_tipo, v_valor),
      desconto = c.valor_tabela - public.aplicar_desconto(c.valor_tabela, v_tipo, v_valor),
      situacao = case when public.aplicar_desconto(c.valor_tabela, v_tipo, v_valor) = 0 then 'isenta'::public.situacao_cobranca else c.situacao end,
      observacao = case when public.aplicar_desconto(c.valor_tabela, v_tipo, v_valor) = 0 then 'Bolsa integral' else c.observacao end
  where c.atleta_id = v_atleta
    and c.situacao = 'em_aberto'
    and c.vencimento >= public.hoje()
    and c.valor_esperado is distinct from public.aplicar_desconto(c.valor_tabela, v_tipo, v_valor);
  return coalesce(new, old);
end;
$$;

drop trigger if exists atleta_financeiro_recalcula on public.atleta_financeiro;
create trigger atleta_financeiro_recalcula after insert or update or delete on public.atleta_financeiro
  for each row execute function public.recalcular_cobrancas_desconto();

-- Uma vez: acerta as cobranças em aberto e a vencer de quem teve o desconto mudado antes desta regra existir
update public.cobrancas c
set valor_esperado = public.aplicar_desconto(c.valor_tabela, f.desconto_tipo, f.desconto_valor),
    desconto = c.valor_tabela - public.aplicar_desconto(c.valor_tabela, f.desconto_tipo, f.desconto_valor)
from public.atletas a
left join public.atleta_financeiro f on f.atleta_id = a.id
where c.atleta_id = a.id
  and c.situacao = 'em_aberto'
  and c.vencimento >= public.hoje()
  and public.aplicar_desconto(c.valor_tabela, f.desconto_tipo, f.desconto_valor) > 0
  and c.valor_esperado is distinct from public.aplicar_desconto(c.valor_tabela, f.desconto_tipo, f.desconto_valor);

revoke all on function public.recalcular_cobrancas_desconto() from public, anon;
grant execute on function public.recalcular_cobrancas_desconto() to authenticated;

notify pgrst, 'reload schema';
