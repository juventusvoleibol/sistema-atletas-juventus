# Sistema Juventus Vôlei

Sistema interno da escolinha de vôlei da Juventus: cadastro de atletas, listas em PDF e mensalidades.
O documento-mestre do projeto é o [CLAUDE.md](CLAUDE.md).

## O que precisa estar instalado no computador

| Programa | Para quê | Onde baixar |
|---|---|---|
| **Node.js 22** (LTS) | roda o sistema (Next.js) | https://nodejs.org |
| **Docker Desktop** | roda uma cópia local do Supabase (banco, login) | https://www.docker.com/products/docker-desktop |
| **Git** | baixa e guarda o código | https://git-scm.com |

O Docker Desktop precisa estar **aberto** sempre que você for usar o sistema localmente.

## Primeira vez

Na pasta do projeto:

```bash
npm install
```

```bash
npm run db:start
```

O `db:start` demora alguns minutos na primeira vez (baixa o Supabase). No fim, ele mostra endereços e chaves.
Crie o arquivo `.env.local` copiando o `.env.example` e preencha:

- `NEXT_PUBLIC_SUPABASE_URL` = o valor de **Project URL** (normalmente `http://127.0.0.1:54321`)
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = o valor de **Publishable** (começa com `sb_publishable_`)

## Dia a dia

```bash
npm run db:start
```

```bash
npm run dev
```

Abra http://127.0.0.1:3000 no navegador.

## Usuários de teste (dados fictícios)

Senha de todos: `juventus123`

| E-mail | Perfil |
|---|---|
| admin@exemplo.com | Administração |
| financeiro@exemplo.com | Financeiro |
| treinador@exemplo.com | Treinador |
| inativo@exemplo.com | Usuário desativado (não entra) |

E-mails enviados pelo sistema local (ex.: recuperação de senha) aparecem em http://127.0.0.1:54324.
O painel do banco local (Supabase Studio) fica em http://127.0.0.1:54323.

## Comandos úteis

| Comando | O que faz |
|---|---|
| `npm run db:reset` | Apaga o banco local e recria do zero, com os dados fictícios |
| `npm run db:test` | Testa as permissões do banco (RLS) por perfil |
| `npm test` | Testes automáticos do código |
| `npm run db:stop` | Desliga o Supabase local |

## Dados reais

Nunca coloque dados reais no código, no seed ou no git. Arquivos reais de teste (planilhas, relatórios do banco)
ficam na pasta `dados-reais/`, que o git ignora.
