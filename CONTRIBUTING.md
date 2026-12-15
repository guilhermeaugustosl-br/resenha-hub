# Como contribuir

1. Combine a tarefa antes de começar.
2. Faça um fork do repositório, trabalhe numa branch do seu fork e abra um PR para a `main` daqui. Nada entra direto.
3. O PR só entra com CI verde e aprovação do dono do projeto.
4. Nunca faça commit de senha, chave ou `.env.local`.
5. Mudança no banco vai como migração em `drizzle/` (`npm run db:generate`).
6. O código não é de uso livre (veja `LICENSE`). Ao abrir um PR, você concorda que a contribuição passa a fazer parte do projeto sob esses termos.

## Rodar

```bash
npm install
npm test
```

Para abrir o site: crie um projeto grátis seu no Supabase, copie `.env.example` para `.env.local` com os dados dele, rode `npm run db:migrate` e `npm run dev`.
