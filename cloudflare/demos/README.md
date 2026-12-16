# Demos das partidas (Cloudflare R2 + Worker)

O MatchZy manda a demo do GOTV no fim de cada mapa para este Worker, que grava
no R2 (10 GB grátis, download sem custo) e avisa o site. A página da partida
mostra o botão de download com link assinado que expira em 1 hora.

## Uma vez só (painel do Cloudflare, conta grátis)

1. **R2 → Create bucket** com o nome `resenha-demos`.
2. No bucket: **Settings → Object lifecycle rules → Add rule**: apagar objetos
   depois de **30 dias** (o site esconde o botão no mesmo prazo).
3. **Workers & Pages → Create → Worker** chamado `resenha-demos`; cole o
   conteúdo de `worker.js` e faça o deploy.
4. No Worker, **Settings**:
   - **Bindings → R2 bucket**: nome `DEMOS`, bucket `resenha-demos`;
   - **Variables**: `SITE_URL` = `https://resenha-hub.vercel.app`;
   - **Secret**: `DEMO_LINK_SECRET` = uma frase aleatória longa (40+ caracteres).
5. Na Vercel (Settings → Environment Variables, Production), e depois Redeploy:
   - `DEMO_BASE_URL` = a URL do Worker (ex.: `https://resenha-demos.<conta>.workers.dev`);
   - `DEMO_LINK_SECRET` = a mesma frase do passo 4.

Quem preferir linha de comando: `npx wrangler deploy` nesta pasta e
`npx wrangler secret put DEMO_LINK_SECRET`.

## No servidor

`tv_enable 1` no server.cfg (o MatchZy só grava demo com o GOTV ligado). A
config da partida já liga `matchzy_demo_upload_url` quando a Vercel tem as duas
variáveis.

## Limites

- O plano grátis do Worker recusa envios acima de **100 MB**. Se um mapa longo
  passar disso, a demo fica só no servidor (pasta `csgo/MatchZy/`).
- 10 GB no R2 dão uns 70 a 100 mapas; a regra de 30 dias segura o espaço.
