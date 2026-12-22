-- =====================================================================
-- Desempenho: as regras de acesso (RLS) passam a conferir o perfil de quem consulta
-- UMA vez por consulta, e não uma vez por linha (recomendação do Supabase:
-- envolver a função num "select"). As regras são exatamente as mesmas.
-- Medido com ~800 atletas: consultas de 36 ms → 0,5 ms e de 104 ms → 2 ms.
-- =====================================================================
do $$
declare
  p record;
  novo_using text;
  novo_check text;
begin
  for p in select schemaname, tablename, policyname, cmd, qual, with_check from pg_policies where schemaname = 'public' loop
    novo_using := case when p.qual is null then null
      else regexp_replace(p.qual, '(eh_admin_ou_financeiro|eh_admin|usuario_ativo)\(\)', '(select public.\1())', 'g') end;
    novo_check := case when p.with_check is null then null
      else regexp_replace(p.with_check, '(eh_admin_ou_financeiro|eh_admin|usuario_ativo)\(\)', '(select public.\1())', 'g') end;
    novo_using := regexp_replace(novo_using, 'auth\.uid\(\)', '(select auth.uid())', 'g');
    novo_check := regexp_replace(novo_check, 'auth\.uid\(\)', '(select auth.uid())', 'g');
    if novo_using is not null and novo_check is not null then
      execute format('alter policy %I on %I.%I using (%s) with check (%s)', p.policyname, p.schemaname, p.tablename, novo_using, novo_check);
    elsif novo_using is not null then
      execute format('alter policy %I on %I.%I using (%s)', p.policyname, p.schemaname, p.tablename, novo_using);
    elsif novo_check is not null then
      execute format('alter policy %I on %I.%I with check (%s)', p.policyname, p.schemaname, p.tablename, novo_check);
    end if;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
