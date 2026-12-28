-- =====================================================================
-- Número de cadastro (pedido do dono): 0001, 0002... em uma contagem só,
-- compartilhada entre atletas e comissão técnica. Gerado sozinho, na ordem em que
-- as pessoas entram no sistema (na importação, na ordem das linhas da planilha).
-- Não muda depois de criado e nunca é reaproveitado (nem depois de exclusão LGPD).
-- =====================================================================
create sequence public.codigo_pessoa_seq as integer start 1;

alter table public.atletas add column codigo integer;
alter table public.comissao_tecnica add column codigo integer;

-- quem já está cadastrado: atletas primeiro, depois a comissão técnica, pela ordem de cadastro
with ordem as (
  select id, row_number() over (order by criado_em, id) as n from public.atletas
)
update public.atletas a set codigo = o.n from ordem o where o.id = a.id;

with ordem as (
  select id, (select count(*) from public.atletas) + row_number() over (order by criado_em, id) as n
  from public.comissao_tecnica
)
update public.comissao_tecnica c set codigo = o.n from ordem o where o.id = c.id;

select setval('public.codigo_pessoa_seq',
  greatest(coalesce((select max(codigo) from public.atletas), 0), coalesce((select max(codigo) from public.comissao_tecnica), 0), 1),
  (select count(*) from public.atletas) + (select count(*) from public.comissao_tecnica) > 0);

alter table public.atletas alter column codigo set not null, add constraint atletas_codigo_unico unique (codigo);
alter table public.comissao_tecnica alter column codigo set not null, add constraint comissao_codigo_unico unique (codigo);

-- O número sempre vem da contagem e não pode ser trocado
create or replace function public.definir_codigo_pessoa()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.codigo := nextval('public.codigo_pessoa_seq');
  else
    new.codigo := old.codigo;
  end if;
  return new;
end;
$$;

create trigger atletas_codigo before insert or update of codigo on public.atletas
  for each row execute function public.definir_codigo_pessoa();
create trigger comissao_codigo before insert or update of codigo on public.comissao_tecnica
  for each row execute function public.definir_codigo_pessoa();

revoke execute on function public.definir_codigo_pessoa() from public, anon;
grant usage on sequence public.codigo_pessoa_seq to authenticated, service_role;

-- lista de atletas: o número entra na visão
create or replace view public.vw_atletas with (security_invoker = true) as
 SELECT a.id,
    a.nome,
    a.nome_normalizado,
    a.cpf,
    a.data_nascimento,
    m.id AS matricula_id,
    m.temporada,
    m.situacao,
    t.id AS turma_id,
    t.nome AS turma_nome,
    t.naipe,
    n.id AS nucleo_id,
    n.nome AS nucleo_nome,
    n.sigla AS nucleo_sigla,
    COALESCE(a.categoria_manual_id, categoria_calculada(a.data_nascimento, COALESCE(m.temporada, ano_atual()))) AS categoria_id,
    rc.nome AS categoria_nome,
    (a.categoria_manual_id IS NOT NULL) AS categoria_manual,
    rf.id AS resp_financeiro_id,
    rf.nome AS resp_financeiro_nome,
    arf.parentesco AS resp_financeiro_parentesco,
    rf.celular AS resp_financeiro_celular,
    a.codigo
   FROM ((((((atletas a
     LEFT JOIN LATERAL ( SELECT mm.id,
            mm.atleta_id,
            mm.temporada,
            mm.turma_id,
            mm.situacao,
            mm.data_entrada,
            mm.importacao_id,
            mm.criado_em,
            mm.atualizado_em
           FROM matriculas mm
          WHERE (mm.atleta_id = a.id)
          ORDER BY mm.temporada DESC
         LIMIT 1) m ON (true))
     LEFT JOIN turmas t ON ((t.id = m.turma_id)))
     LEFT JOIN nucleos n ON ((n.id = t.nucleo_id)))
     LEFT JOIN regras_categoria rc ON ((rc.id = COALESCE(a.categoria_manual_id, categoria_calculada(a.data_nascimento, COALESCE(m.temporada, ano_atual()))))))
     LEFT JOIN atleta_responsaveis arf ON (((arf.atleta_id = a.id) AND arf.financeiro)))
     LEFT JOIN responsaveis rf ON ((rf.id = arf.responsavel_id)));

notify pgrst, 'reload schema';
