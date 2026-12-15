# RESENHA HUB

Plataforma da comunidade Resenha CS2: convites, agenda, lobbies com check-in, times 5x5 balanceados, veto de mapas, integração com o servidor (MatchZy), resultados, rating, ranking, temporadas e estatísticas.

Site: https://resenha-hub.vercel.app

## Stack

- **Next.js** (App Router, TypeScript) na Vercel
- **Supabase**: PostgreSQL, Auth (e-mail e senha, só por convite) e Realtime
- **Drizzle ORM** para esquema e migrações (`src/db/schema.ts`, `drizzle/`)
- **Vitest** e **Playwright** para testes

## Segurança

- O navegador só lê (com RLS) e escuta eventos ao vivo. Toda escrita passa pelo servidor, que confere o papel (`admin` > `organizer` > `member`). Ver [docs/permissoes.md](docs/permissoes.md).
- Nenhuma credencial da Steam é pedida ou guardada, só o SteamID64.
- Segredos ficam só nas variáveis de ambiente (`.env.example` lista todas).

## Rodar e contribuir

Veja o [CONTRIBUTING.md](CONTRIBUTING.md).

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run lint` / `npm run typecheck` | ESLint e TypeScript |
| `npm test` | Testes (banco em memória) |
| `npm run e2e` | Testes no navegador ([e2e/README.md](e2e/README.md)) |
| `npm run db:generate` | Gera migração a partir do esquema |
| `npm run db:migrate` | Aplica migrações pendentes |
