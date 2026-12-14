# RESENHA HUB

Plataforma privada da comunidade Resenha CS2: jogadores, lobbies, times 5x5 balanceados, veto de mapas, resultados e ranking.

## Stack

- **Next.js** (App Router, TypeScript) na Vercel
- **Supabase**: PostgreSQL, Auth (e-mail e senha, por convite) e Realtime, região São Paulo
- **Drizzle ORM** para esquema e migrações
- **Vitest** para testes

Decisões e modelo de dados: veja o documento de arquitetura do projeto.

## Segurança em uma frase

O navegador só lê (com RLS) e escuta eventos ao vivo; toda escrita passa pelo servidor, que confere o papel do jogador (`admin` > `organizer` > `member`). Nenhuma credencial da Steam é pedida ou guardada.

## Acesso (Etapa 1)

- Só entra quem tem convite: um admin gera o link em `/admin/convites` (uso único, vale 1, 7 ou 30 dias).
- O link abre `/convite/<código>`, onde a pessoa cria a conta com e-mail e senha (10+ caracteres).
- O cadastro público do Supabase fica desligado; a conta é criada pelo servidor com a chave `service_role`, e o convite é consumido numa transação.
- `/perfil`: nick e SteamID64 opcional. `src/proxy.ts` renova a sessão e manda quem não está logado para `/login`.

## Quer contribuir?

Leia o [CONTRIBUTING.md](CONTRIBUTING.md): fluxo de tarefas, branches, PRs, banco de teste e regras.

## Rodando localmente

```bash
cp .env.example .env.local   # preencha com os dados do Supabase
npm install
npm run db:migrate           # aplica as migrações no banco
npm run dev                  # http://localhost:3000
```

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run lint` / `npm run typecheck` | ESLint e TypeScript |
| `npm test` | Testes (Vitest) |
| `npm run db:generate` | Gera migração a partir de `src/db/schema.ts` |
| `npm run db:migrate` | Aplica migrações pendentes |

## Banco de dados

- `drizzle/0000_functions.sql`: função `is_active_member()` (hoje em `private`) usada pelas políticas de RLS
- `drizzle/0001_init.sql`: 13 tabelas, RLS ligada em todas
- `drizzle/0002_seed_and_realtime.sql`: pool de mapas e tabelas do Realtime
- `drizzle/0003` e `0004`: movem `is_active_member()` para o schema `private`, fora da API REST

Tabelas sem política de leitura (`invites`, `game_servers`, `audit_log`) só são acessadas pelo servidor.
