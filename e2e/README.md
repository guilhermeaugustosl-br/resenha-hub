# Testes ponta a ponta (Playwright)

Simulam mixes inteiros no navegador (`e2e/partida.spec.ts`), com 11 pessoas,
cada uma na sua sessão:

1. admin abre a temporada;
2. MD1: organizador cria o lobby, os 9 entram, check-in (uns confirmam
   sozinhos, o organizador confirma o resto), montar e confirmar times, veto
   pelos dois capitães, placar, encerrar, ranking, histórico e temporada;
3. MD3: jogador comum não cria lobby, sorteio de mapas, quem não é capitão só
   espera, placar 2 x 0 encerra sem o 3º mapa, todos com 2 jogos;
4. treino: lobby marcado como treino segue o mesmo fluxo, mas ranking e
   temporada continuam iguais; o histórico mostra o selo e o filtro separa
   treino de valendo;
5. fila de espera: o 11º entra na fila, um jogador perde o prazo do check-in,
   sai com advertência por no-show, o reserva sobe e confirma; o organizador
   cancela o lobby. (O prazo é adiantado direto no banco local, sem esperar.)
6. timer do veto: o organizador escolhe o tempo por jogada, o contador zera com
   a página aberta e a tela mostra o ban automático sozinha; ninguém volta e o
   veto termina sozinho, com a partida em jogo. (O relógio da vez também é
   adiantado no banco.)
7. sala da partida (`e2e/sala-partida.spec.ts`): draft dos capitães (par ou
   ímpar secreto, escolha em dois passos no computador e no celular, só com o
   teclado, duas abas do mesmo capitão, desfazer e refazer), veto, PARTIDA LIBERADA uma vez só, o
   lobby vira /partidas/[id] para todos, recarregar mantém o estado e o
   organizador fecha pelo lobby com ?gerenciar=1. Sem servidor CS2: o servidor
   cadastrado não tem RCON, então a liberação cai no plano B (comando). No
   fim, o "Bora mais uma" abre outro lobby com os mesmos 10.

8. tour guiado (`e2e/tour.spec.ts`): passa por todos os tours no computador e no
   celular e confere se cada passo acha o seu alvo. Mudou uma tela e falhou
   aqui? Acerte o seletor ou o texto em `src/lib/tours.ts`.
9. imagem do resultado (`e2e/resultado-imagem.spec.ts`): baixa a arte de cada
   tipo de partida (completa, sem MVP oficial, treino, série, sem stats) e testa
   o compartilhamento do celular, simulado. As imagens ficam em `test-results/`.
10. busca rápida (`e2e/busca.spec.ts`): atalho, teclado, uma consulta só por
   pausa na digitação, filtros de partida, permissões, falha de rede e celular.

## Como funciona

- **Banco**: um Postgres local de verdade. `e2e/support/db.mjs` zera o banco,
  aplica as migrações de `drizzle/` (com os mesmos stubs do Supabase de
  `src/test/pglite.ts`) e cria os 11 jogadores. Ele se recusa a rodar se o
  `DATABASE_URL` não for local.
- **Login**: `e2e/support/fake-auth.mjs` imita o Supabase Auth só nos endpoints
  que o app usa (login por senha, renovar sessão, `GET /user`, logout). O app
  roda **sem nenhuma mudança**: o build de teste só aponta
  `NEXT_PUBLIC_SUPABASE_URL` para ele. Nenhum login falso entra no código do app.
- **App**: `next start` do build de produção.
- O Realtime não existe nesses testes; as telas são recarregadas. A exceção é
  `e2e/draft-dois-capitaes.spec.ts`, abaixo.

## Dois capitães com o Realtime de verdade

`e2e/draft-dois-capitaes.spec.ts` faz o draft com dois usuários de teste, cada um
no seu navegador, sem recarregar a página: a vez passa sozinha, escolha fora da
vez é recusada pelo servidor, abas e requisições simultâneas, conexão que cai e
página aberta no instante da escolha. A cada escolha, compara as telas entre si e
com o banco. Usa o Postgres e o Realtime oficiais do Supabase em Docker, na sua
máquina; sem eles, o teste é pulado. No CI é o job `tempo-real`.

```sh
eval "$(bash e2e/support/realtime.sh)"
npm run e2e -- draft-dois-capitaes agenda-tempo-real
```

`e2e/agenda-tempo-real.spec.ts` usa a mesma montagem: voto, marcar todos e lobby
novo aparecem para quem está com a Agenda aberta, sem recarregar.

## Rodar na sua máquina

Precisa de um Postgres 16 em `127.0.0.1:5432` (usuário/senha `postgres`) com o
banco `resenha_e2e`, ou passe outro `DATABASE_URL` local.

```sh
npx playwright install chromium   # uma vez
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=e2e-anon npm run build
npm run e2e
```

Atenção: esse build aponta para o auth falso. Rode `npm run build` normal de
novo antes de usar o app de verdade.

No GitHub, o job `e2e` do CI faz tudo isso sozinho e, se falhar, guarda o
relatório com prints e trace como artefato `playwright-report`.
