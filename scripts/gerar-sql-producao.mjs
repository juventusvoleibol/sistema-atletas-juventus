// Gera os arquivos SQL para criar o banco de PRODUÇÃO do zero (CLAUDE.md, etapa 8):
//   1-estrutura.sql      todas as migrações, em ordem (tabelas, regras de acesso, funções)
//   2-dados-iniciais.sql núcleos, turmas, preços, temporada, categorias, campos e limiares (sem nada fictício)
// Rodar na pasta do projeto: node scripts/gerar-sql-producao.mjs
// Os arquivos vão para a pasta producao-sql/ (fora do git).
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const saida = "producao-sql";
mkdirSync(saida, { recursive: true });

const migracoes = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
const estrutura = [
  "-- Banco de PRODUÇÃO da Juventus Vôlei: estrutura completa (todas as migrações, em ordem).",
  "-- Rodar UMA vez, num projeto Supabase novo e vazio, no SQL Editor. Depois rodar 2-dados-iniciais.sql.",
  "",
  ...migracoes.map((f) => `-- ===================== ${f} =====================\n${readFileSync(`supabase/migrations/${f}`, "utf8").trim()}\n`),
].join("\n");
writeFileSync(`${saida}/1-estrutura.sql`, estrutura);

const seed = readFileSync("supabase/seed.sql", "utf8");
const ini = seed.indexOf("-- >>> INÍCIO DOS DADOS DE PRODUÇÃO");
const fim = seed.indexOf("-- <<< FIM DOS DADOS DE PRODUÇÃO");
if (ini < 0 || fim < 0) throw new Error("Marcadores dos dados de produção não encontrados em supabase/seed.sql");
const dados = seed.slice(seed.indexOf("\n", ini) + 1, fim).trim();
if (/exemplo\.com|FICT[IÍ]CI/i.test(dados)) throw new Error("Os dados de produção contêm algo fictício. Confira supabase/seed.sql.");
writeFileSync(`${saida}/2-dados-iniciais.sql`, [
  "-- Banco de PRODUÇÃO: dados iniciais reais (CLAUDE.md, seção 5 e decisões da seção 16).",
  "-- Nenhum usuário, atleta ou dado fictício. Rodar UMA vez, depois de 1-estrutura.sql.",
  "begin;",
  dados,
  "-- a carga inicial não é \"alteração\": o histórico começa vazio",
  "truncate public.auditoria;",
  "commit;",
  "",
].join("\n"));
console.log(`Gerados em ${saida}/: 1-estrutura.sql (${migracoes.length} migrações) e 2-dados-iniciais.sql`);
