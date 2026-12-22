-- =====================================================================
-- Comissão técnica (pedido do dono, 22/12/2026): treinadores, auxiliares e preparador físico,
-- com ou sem login no sistema. Usada para ligar pessoas às turmas e no bloco
-- "Comissão técnica" da Listagem de Atletas em PDF.
-- Substitui turma_treinadores (que ligava só usuários com perfil treinador).
-- =====================================================================
create table public.comissao_tecnica (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (btrim(nome) <> ''),
  funcao text not null default 'treinador' check (funcao in ('treinador', 'auxiliar', 'preparador_fisico', 'outro')),
  celular text,
  cpf text unique check (cpf is null or (cpf ~ '^\d{11}$' and public.cpf_valido(cpf))),
  data_nascimento date,
  email text,
  perfil_id uuid unique references public.perfis (id) on delete set null, -- login no sistema (opcional)
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create trigger comissao_tecnica_atualizado_em before update on public.comissao_tecnica
  for each row execute function public.definir_atualizado_em();

create table public.turma_comissao (
  turma_id uuid not null references public.turmas (id) on delete cascade,
  membro_id uuid not null references public.comissao_tecnica (id) on delete cascade,
  primary key (turma_id, membro_id)
);
create index turma_comissao_membro_idx on public.turma_comissao (membro_id);

-- leva os treinadores que já estavam ligados às turmas (e os usuários com perfil treinador)
insert into public.comissao_tecnica (nome, email, perfil_id)
select p.nome, u.email, p.id
from public.perfis p left join auth.users u on u.id = p.id
where (p.papel = 'treinador' and p.ativo) or exists (select 1 from public.turma_treinadores tt where tt.perfil_id = p.id);
insert into public.turma_comissao (turma_id, membro_id)
select tt.turma_id, c.id from public.turma_treinadores tt join public.comissao_tecnica c on c.perfil_id = tt.perfil_id
on conflict do nothing;
drop table public.turma_treinadores;

-- RLS: todos os usuários ativos veem (o treinador usa nas listas); só o admin altera
alter table public.comissao_tecnica enable row level security;
alter table public.turma_comissao enable row level security;
do $$
declare
  t text;
begin
  foreach t in array array['comissao_tecnica', 'turma_comissao'] loop
    execute format('create policy "ativos veem" on public.%I for select to authenticated using (public.usuario_ativo())', t);
    execute format('create policy "admin insere" on public.%I for insert to authenticated with check (public.eh_admin())', t);
    execute format('create policy "admin altera" on public.%I for update to authenticated using (public.eh_admin()) with check (public.eh_admin())', t);
    execute format('create policy "admin exclui" on public.%I for delete to authenticated using (public.eh_admin())', t);
  end loop;
end;
$$;

-- auditoria (quem criou ou alterou, antes e depois)
create trigger comissao_tecnica_auditoria after insert or update or delete on public.comissao_tecnica
  for each row execute function public.auditar();
create trigger turma_comissao_auditoria after insert or update or delete on public.turma_comissao
  for each row execute function public.auditar('turma_id');

grant select, insert, update, delete on public.comissao_tecnica, public.turma_comissao to authenticated;

notify pgrst, 'reload schema';
