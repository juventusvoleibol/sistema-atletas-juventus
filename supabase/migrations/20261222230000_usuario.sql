-- =====================================================================
-- Login por nome de usuário (pedido do dono): a pessoa entra com "nome.sobrenome";
-- o e-mail continua guardado por trás (o Supabase entra pelo e-mail e a recuperação
-- de senha manda o link para ele).
-- =====================================================================
alter table public.perfis add column if not exists usuario text;

-- quem já tem login recebe um usuário a partir da parte do e-mail antes do "@"
-- (ex.: admin@exemplo.com → admin); repetidos ganham um número no fim
with base as (
  select p.id,
         coalesce(nullif(btrim(regexp_replace(lower(extensions.unaccent(split_part(u.email, '@', 1))), '[^a-z0-9.]+', '.', 'g'), '.'), ''), 'usuario') as b
  from public.perfis p join auth.users u on u.id = p.id
  where p.usuario is null
),
numerado as (
  select id, b, row_number() over (partition by b order by id) as n from base
)
update public.perfis p
set usuario = case when n.n = 1 then n.b else n.b || n.n end
from numerado n where n.id = p.id;

alter table public.perfis alter column usuario set not null;
alter table public.perfis add constraint perfis_usuario_formato
  check (usuario ~ '^[a-z0-9]+(\.[a-z0-9]+)*$' and length(usuario) between 2 and 60);
create unique index if not exists perfis_usuario_idx on public.perfis (usuario);

notify pgrst, 'reload schema';
