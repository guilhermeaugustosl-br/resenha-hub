# Demos das partidas (Cloudflare R2 + Worker)

O MatchZy manda a demo do GOTV no fim de cada mapa para a Edge Function
`demo-upload` do Supabase (`supabase/functions/demo-upload`), que grava no R2
(10 GB grátis, download sem custo) e avisa o site. O Worker daqui serve o
download; o envio pelo Worker (`/upload`) só aceita até 100 MB, e uma partida
inteira passa disso (a partida 27 deu 288 MB). A página da partida
mostra o botão de download com link assinado que expira em 1 hora.

## Uma vez só (painel do Cloudflare, conta grátis)

1. **R2 → Create bucket** com o nome `resenha-demos`.
2. No bucket: **Settings → Object lifecycle rules → Add rule**: apagar objetos
   depois de **15 dias** (o site esconde o botão no mesmo prazo).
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

## Receptor no Supabase (envio acima de 100 MB)

1. Cloudflare: **R2 → Gerenciar tokens de API → Criar token**, permissão
   *Leitura e gravação de objetos* só no bucket `resenha-demos`. Anote o
   *ID da chave de acesso*, a *Chave de acesso secreta* e o *ID da conta*.
2. Supabase: **Edge Functions → Secrets** com `R2_ACCOUNT_ID`,
   `R2_ACCESS_KEY_ID` e `R2_SECRET_ACCESS_KEY`, ou no Vault do banco com os
   nomes `r2_account_id`, `r2_access_key_id` e `r2_secret_access_key`
   (`select vault.create_secret('<valor>', '<nome>')`). Hoje estão no Vault.
   A chave secreta do S3 é o SHA-256 do valor do token da API.
3. A função já está publicada (sem JWT, ver `supabase/config.toml`). O site
   manda o MatchZy para ela sozinho (`NEXT_PUBLIC_SUPABASE_URL`);
   `DEMO_UPLOAD_URL` na Vercel troca o destino se precisar.

Limite: o envio tem de terminar em 150 s (Supabase grátis).

## No servidor

`tv_enable 1` no server.cfg (o MatchZy só grava demo com o GOTV ligado). A
config da partida já liga `matchzy_demo_upload_url` quando a Vercel tem as duas
variáveis.

## Limites

- Uma demo de mapa inteiro tem uns 300 MB: 10 GB no R2 dão uns 30 mapas, e a
  regra de 15 dias do bucket segura o espaço.
