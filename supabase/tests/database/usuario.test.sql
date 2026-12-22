-- Login por nome de usuário. Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(4);
select is((select usuario from public.perfis where id = '00000000-0000-4000-a000-000000000001'), 'admin.teste', 'usuário de teste do admin');
select throws_ok($$update public.perfis set usuario = 'financeiro.teste' where id = '00000000-0000-4000-a000-000000000001'$$, '23505', null, 'usuário é único');
select throws_ok($$update public.perfis set usuario = 'Carlos Silva' where id = '00000000-0000-4000-a000-000000000001'$$, '23514', null, 'só letras minúsculas, números e pontos');
select lives_ok($$update public.perfis set usuario = 'carlos.silva2' where id = '00000000-0000-4000-a000-000000000001'$$, 'formato nome.sobrenome com número aceito');
select * from finish();
rollback;
