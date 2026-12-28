-- =====================================================================
-- Bloqueio por tentativas (auditoria independente, achado M3).
-- Antes: a tentativa era contada em passos separados (ler, somar, gravar), e muitas
-- tentativas ao mesmo tempo passavam do limite; e qualquer pessoa conseguia trancar
-- a conta de outra errando a senha de propósito.
-- Agora: cada tentativa é contada num único comando, ANTES de conferir a senha, em três contadores:
--   par   = conta + endereço de internet (IP): 10 senhas erradas seguidas bloqueiam (decisão da etapa 9);
--   conta = a conta, de qualquer lugar: 50 erradas em 15 minutos (ataque espalhado);
--   ip    = o endereço de internet, em qualquer conta: 30 erradas em 15 minutos.
-- Quem erra de propósito a senha do admin de outro lugar tranca só o próprio IP, não o admin.
-- Só o servidor (chave secreta) usa estas funções e a tabela.
-- =====================================================================
truncate public.tentativas_login;
alter table public.tentativas_login rename column email to chave;
alter table public.tentativas_login add column janela_inicio timestamptz not null default now();

create or replace function public.login_tentativa(p_conta text, p_ip text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_conta text := lower(btrim(coalesce(p_conta, '')));
  v_ip text := coalesce(nullif(btrim(p_ip), ''), 'desconhecido');
  v_chaves text[] := array['par:' || v_conta || '|' || v_ip, 'conta:' || v_conta, 'ip:' || v_ip];
  v_limites int[] := array[10, 50, 30];
  v_falhas int;
  v_bloq timestamptz;
  v_ate timestamptz;
  v_restantes int;
begin
  for i in 1 .. 3 loop
    insert into public.tentativas_login as t (chave, falhas, janela_inicio, atualizado_em)
    values (v_chaves[i], 1, now(), now())
    on conflict (chave) do update set
      falhas = case when t.bloqueado_ate > now() then t.falhas
                    when t.janela_inicio < now() - interval '15 minutes' then 1
                    else t.falhas + 1 end,
      janela_inicio = case when t.bloqueado_ate > now() then t.janela_inicio
                           when t.janela_inicio < now() - interval '15 minutes' then now()
                           else t.janela_inicio end,
      bloqueado_ate = case when t.bloqueado_ate > now() then t.bloqueado_ate end,
      atualizado_em = now()
    returning t.falhas, t.bloqueado_ate into v_falhas, v_bloq;

    -- tentativas ao mesmo tempo: quem passou do limite nem chega a conferir a senha
    if v_bloq is null and v_falhas > v_limites[i] then
      v_bloq := now() + interval '15 minutes';
      update public.tentativas_login set bloqueado_ate = v_bloq where chave = v_chaves[i];
    end if;
    if v_bloq > now() then v_ate := greatest(v_ate, v_bloq); end if;
    if i = 1 then v_restantes := v_limites[1] - v_falhas; end if;
  end loop;

  return jsonb_build_object('bloqueado_ate', v_ate, 'restantes', greatest(v_restantes, 0));
end;
$$;

create or replace function public.login_resultado(p_conta text, p_ip text, p_certo boolean)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_conta text := lower(btrim(coalesce(p_conta, '')));
  v_ip text := coalesce(nullif(btrim(p_ip), ''), 'desconhecido');
  v_ate timestamptz;
begin
  if p_certo then
    -- senha certa: zera o par e não conta esta tentativa como erro da conta nem do IP
    delete from public.tentativas_login where chave = 'par:' || v_conta || '|' || v_ip;
    update public.tentativas_login set falhas = greatest(falhas - 1, 0)
    where chave in ('conta:' || v_conta, 'ip:' || v_ip) and bloqueado_ate is null;
    return jsonb_build_object('bloqueado_ate', null);
  end if;
  -- senha errada: quem chegou ao limite fica bloqueado já a partir de agora
  update public.tentativas_login t set bloqueado_ate = now() + interval '15 minutes'
  where t.bloqueado_ate is null and t.janela_inicio >= now() - interval '15 minutes'
    and ((t.chave = 'par:' || v_conta || '|' || v_ip and t.falhas >= 10)
      or (t.chave = 'conta:' || v_conta and t.falhas >= 50)
      or (t.chave = 'ip:' || v_ip and t.falhas >= 30));
  select max(bloqueado_ate) into v_ate from public.tentativas_login
  where chave in ('par:' || v_conta || '|' || v_ip, 'conta:' || v_conta, 'ip:' || v_ip) and bloqueado_ate > now();
  return jsonb_build_object('bloqueado_ate', v_ate);
end;
$$;

-- tira o bloqueio de uma conta (nova senha provisória dada pelo admin)
create or replace function public.login_desbloquear(p_conta text)
returns void
language sql
set search_path = ''
as $$
  delete from public.tentativas_login
  where chave = 'conta:' || lower(btrim(p_conta)) or chave like 'par:' || lower(btrim(p_conta)) || '|%';
$$;

revoke execute on function public.login_tentativa(text, text) from public, anon, authenticated;
revoke execute on function public.login_resultado(text, text, boolean) from public, anon, authenticated;
revoke execute on function public.login_desbloquear(text) from public, anon, authenticated;
grant execute on function public.login_tentativa(text, text) to service_role;
grant execute on function public.login_resultado(text, text, boolean) to service_role;
grant execute on function public.login_desbloquear(text) to service_role;

notify pgrst, 'reload schema';
