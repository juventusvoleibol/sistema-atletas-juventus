# Sistema Juventus Vôlei

Sistema interno da escolinha de vôlei da Juventus: cadastro de atletas, listas em PDF e mensalidades.
O documento-mestre do projeto é o [CLAUDE.md](CLAUDE.md).

## Jeito recomendado: projeto Supabase na nuvem (sem Docker)

O banco de testes fica num projeto do Supabase na nuvem, chamado **juventus-dev**, só com dados fictícios.
Assim dá para abrir o sistema em qualquer computador.

### O que instalar
| Programa | Para quê | Onde baixar |
|---|---|---|
| **Node.js 22** (LTS) | roda o sistema (Next.js) | https://nodejs.org |
| **Git** | baixa e guarda o código | https://git-scm.com |

### Primeira vez (só uma vez, em um computador)
Na pasta do projeto:

```bash
npm install
```

```bash
npx supabase login
```

```bash
npx supabase link --project-ref CODIGO_DO_PROJETO
```

```bash
npx supabase db push --include-seed
```

```bash
npx supabase config push
```

- `CODIGO_DO_PROJETO` é o "Reference ID" do projeto (no painel: Project Settings → General).
- O `link` pede a senha do banco que você criou junto com o projeto.
- O `db push --include-seed` cria as tabelas e os dados fictícios. O `config push` aplica as regras de login (sem cadastro público, senha forte, e-mail em português): ele mostra o que vai mudar e pergunta antes; responda `y`.

### Em cada computador
1. Baixe o projeto com o Git e rode `npm install` na pasta.
2. Copie o arquivo `.env.example` para `.env.local` e preencha com os dados do painel do Supabase
   (Project Settings → API Keys / Data API):
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL (`https://xxxx.supabase.co`)
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = a chave **Publishable** (começa com `sb_publishable_`)
3. Rode:

```bash
npm run dev
```

4. Abra http://localhost:3000.

**Nunca coloque dados reais no juventus-dev.** O projeto de produção será outro, criado na etapa 8.

## Alternativa: Supabase local (com Docker)

Para quem desenvolve. Além do Node.js e do Git, precisa do **Docker Desktop** (https://www.docker.com/products/docker-desktop) aberto.

```bash
npm run db:start
```

No `.env.local`, use o **Project URL** (`http://127.0.0.1:54321`) e a chave **Publishable** que o comando mostrar.
E-mails enviados ficam em http://127.0.0.1:54324 e o painel do banco em http://127.0.0.1:54323.

## Usuários de teste (dados fictícios)

Senha de todos: `juventus123`

| E-mail | Perfil |
|---|---|
| admin@exemplo.com | Administração |
| financeiro@exemplo.com | Financeiro |
| treinador@exemplo.com | Treinador |
| inativo@exemplo.com | Usuário desativado (não entra) |


## Comandos úteis

| Comando | O que faz |
|---|---|
| `npx supabase db push` | Envia para o juventus-dev as mudanças de banco de uma etapa nova |
| `npm run db:reset` | (local) Apaga o banco local e recria do zero, com os dados fictícios |
| `npm run db:test` | (local) Testa as permissões do banco (RLS) por perfil |
| `npm test` | Testes automáticos do código |
| `npm run db:stop` | (local) Desliga o Supabase local |

## Dados reais

Nunca coloque dados reais no código, no seed ou no git. Arquivos reais de teste (planilhas, relatórios do banco)
ficam na pasta `dados-reais/`, que o git ignora.
