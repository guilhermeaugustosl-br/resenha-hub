# Como contribuir com o RESENHA HUB

Valeu por querer ajudar! Este guia explica como o trabalho funciona aqui. A ideia
é simples: **qualquer um pode propor, só o Gui aprova o que vai para o site oficial.**

## Quem faz o quê

| Papel | Quem | Pode |
| --- | --- | --- |
| Dono do produto | Gui (`@guilhermeaugustosl-br`) | Aprovar tarefas, revisar e juntar PRs, mexer no banco e na Vercel de produção |
| Dev convidado | Colaborador com papel **Write** no GitHub | Criar branch, abrir PR, comentar e revisar código |
| Quem não é colaborador | Qualquer pessoa | Fazer um fork e abrir PR a partir dele |

- A branch `main` é o site oficial (cada merge vai para https://resenha-hub.vercel.app).
  Ela é protegida: ninguém além do Gui junta nada nela, e só por PR com o CI verde.
- O arquivo [`.github/CODEOWNERS`](.github/CODEOWNERS) põe o Gui como revisor obrigatório de tudo.
- Devs **não** recebem acesso ao Supabase nem à Vercel de produção. Não precisa: tudo dá
  para fazer com um banco seu de teste (veja abaixo).

## O fluxo, do começo ao fim

1. **Escolha ou proponha uma tarefa** no Product Backlog do Notion (página "Como contribuir"
   no Product HQ). Tarefa nova entra com status **Proposta**.
2. **Espere o Gui mudar para Aprovada.** Não comece nada que não esteja Aprovada: evita
   trabalho jogado fora.
3. **Crie uma branch** a partir da `main` atualizada:
   ```bash
   git checkout main && git pull
   git checkout -b feat/rating-por-desempenho   # ou fix/..., docs/...
   ```
   Se você não é colaborador, faça um fork no GitHub e trabalhe nele do mesmo jeito.
4. **Programe e teste na sua máquina** (veja "Rodar o projeto").
5. **Abra um PR para a `main`.** Preencha o modelo que aparece: o que mudou, por quê,
   como testar e se tem migração de banco. Cite a tarefa do backlog (ex.: `RH-BL-43`).
6. **O CI roda sozinho** (lint, tipos, testes, build e o teste ponta a ponta no navegador).
   PR com CI vermelho não entra.
7. **A Vercel gera uma prévia** do seu PR (um link no próprio PR). O Gui testa por ela.
   Em PR vindo de fork, a prévia só sai depois que o Gui autorizar na Vercel.
8. **O Gui revisa.** Ele pode aprovar, pedir mudanças ou fechar. Se você mandar commit
   novo depois da aprovação, ela cai e precisa de outra.
9. **O Gui junta** (squash merge) e o site oficial atualiza.

## Rodar o projeto

Precisa de Node 22 e npm.

```bash
npm install
npm test          # testes rodam com um Postgres em memória (PGlite): não precisa de banco nenhum
npm run lint
npm run typecheck
```

### Com o site abrindo de verdade (banco de teste seu)

1. Crie um projeto **grátis** seu em https://supabase.com (região São Paulo, se puder).
   Ele é só seu, para teste. Nunca use o banco oficial.
2. `cp .env.example .env.local` e preencha com os dados **do seu** projeto
   (URL, anon key, service_role e o `DATABASE_URL` do Transaction pooler).
   Gere o `SECRETS_KEY` com o comando que está no próprio arquivo.
3. `npm run db:migrate` cria as tabelas no seu banco.
4. Crie seu usuário no painel do seu Supabase (Authentication > Users > Add user, com
   e-mail e senha) e, no SQL Editor **do seu projeto**, transforme ele em admin:
   ```sql
   insert into players (user_id, nickname, role)
   select id, 'MeuNick', 'admin' from auth.users where email = 'seu@email.com'
   on conflict (user_id) do update set role = 'admin';
   ```
   Como admin você gera convites em `/admin/convites` para criar outros jogadores de teste.
5. `npm run dev` e abra http://localhost:3000.

Para rodar o fluxo completo de uma partida no navegador sem Supabase nenhum,
veja [`e2e/README.md`](e2e/README.md).

## Regras que não mudam

- **Nunca faça commit de segredo**: `.env.local`, chaves do Supabase, senha de RCON,
  chave da Faceit, token de qualquer coisa. O repositório é público. Se vazou, avise o
  Gui na hora (a chave precisa ser trocada, apagar o commit não basta).
- **Nada da Steam**: o site não pede nem guarda login ou senha da Steam. Só o SteamID64.
- **Mudança no banco** = arquivo novo de migração em `drizzle/` (gere com
  `npm run db:generate` a partir de `src/db/schema.ts`). Diga no PR. Quem aplica no
  banco oficial é o Gui, antes do merge.
- **Toda escrita passa pelo servidor** e confere o papel (`admin` > `organizer` > `member`).
  O navegador só lê (com RLS). Tabela nova precisa de RLS ligada.
- **PR pequeno e de um assunto só.** É mais fácil de revisar e de desfazer.
- Textos do site e mensagens de commit em **português**.
- Não desligue nem pule teste para o CI passar.

## Dúvidas

Fale com o Gui no grupo da Resenha ou comente no próprio PR.
