# Como contribuir

## Regras

1. **Tarefa só com a etiqueta `aprovada`.** Ideia ou bug novo: abra uma issue. Ela nasce como `proposta` e só vira `aprovada` depois da revisão do dono do projeto.
2. **Nada entra direto na `main`.** Crie uma branch, abra um PR e cite a issue (`Fecha #12`).
3. **Todo PR passa por revisão** e precisa do CI verde (testes, build e e2e). Commit novo depois da aprovação pede revisão de novo.
4. **Sem acesso à produção.** Use um banco seu de teste (abaixo).
5. **Nunca faça commit de segredo** (`.env.local`, chaves, senhas). O repositório é público. Se vazar, avise na hora.
6. **Nada de login da Steam.** O site só guarda o SteamID64.
7. **Mudança no banco** = migração nova em `drizzle/` (`npm run db:generate`). Quem aplica na produção é o dono do projeto.
8. **PR pequeno, de um assunto só**, em português.

## Rodar o projeto

Node 22.

```bash
npm install
npm test        # usa um Postgres em memória, não precisa de banco
```

Para abrir o site na sua máquina:

1. Crie um projeto grátis seu em https://supabase.com.
2. `cp .env.example .env.local` e preencha com os dados do **seu** projeto.
3. `npm run db:migrate`
4. Crie seu usuário em Authentication > Users e vire admin no SQL Editor:
   ```sql
   insert into players (user_id, nickname, role)
   select id, 'MeuNick', 'admin' from auth.users where email = 'seu@email.com'
   on conflict (user_id) do update set role = 'admin';
   ```
5. `npm run dev` e abra http://localhost:3000.

Cada PR também ganha uma prévia do site na Vercel, com o link no próprio PR.
