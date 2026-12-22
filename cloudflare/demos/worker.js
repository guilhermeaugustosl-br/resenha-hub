/**
 * Worker das demos do RESENHA HUB (Cloudflare, plano grátis).
 *
 * POST /upload  ← MatchZy (matchzy_demo_upload_url). Confere o token da
 *                 partida com o site, grava a demo no R2 e avisa o site.
 * GET  /d/<chave>?exp=&sig=  → download com link assinado pelo site.
 *
 * Variáveis: SITE_URL (ex.: https://resenha-hub.vercel.app) e, opcional, o
 * segredo DEMO_LINK_SECRET; sem ele igual ao da Vercel, o link é conferido
 * pelo site (/api/matchzy/demo-link). Bucket R2 ligado como DEMOS.
 * O plano grátis recusa envio acima de 100 MB (antes de chegar aqui).
 */
const TOKEN_HEADER = "X-Resenha-Token";

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/upload") return upload(request, env);
    if (request.method === "GET" && url.pathname.startsWith("/d/")) return download(url, env);
    return new Response("não encontrado", { status: 404 });
  },
};
export default worker;

async function site(env, token, body) {
  return fetch(`${env.SITE_URL}/api/matchzy/demo`, {
    method: "POST",
    headers: { "Content-Type": "application/json", [TOKEN_HEADER]: token },
    body: JSON.stringify(body),
  });
}

async function upload(request, env) {
  const token = request.headers.get(TOKEN_HEADER) ?? "";
  const matchid = Number(request.headers.get("MatchZy-MatchId"));
  const map = Number(request.headers.get("MatchZy-MapNumber"));
  const size = Number(request.headers.get("Content-Length"));
  if (!token || !request.body || !Number.isSafeInteger(size) || size <= 0)
    return new Response("pedido inválido", { status: 400 });

  // O site decide se o token vale (e devolve a chave); nada é gravado antes.
  const check = await site(env, token, { matchid, map, check: true });
  if (!check.ok) return new Response("não autorizado", { status: check.status });
  const { key } = await check.json();

  await env.DEMOS.put(key, request.body, {
    httpMetadata: {
      contentType: "application/octet-stream",
      contentDisposition: `attachment; filename="resenha-${key.replace(/[^a-z0-9-]/gi, "_")}.dem"`,
    },
  });
  const done = await site(env, token, { matchid, map, size });
  return new Response(done.ok ? "ok" : "gravado, mas o site não registrou", {
    status: done.ok ? 200 : 502,
  });
}

async function download(url, env) {
  const key = decodeURIComponent(url.pathname.slice(3));
  const exp = Number(url.searchParams.get("exp"));
  const sig = url.searchParams.get("sig") ?? "";
  if (!/^partida-\d+\/mapa-\d\.dem$/.test(key) || !(exp > Date.now() / 1000))
    return new Response("link expirado ou inválido", { status: 403 });
  if (!(await validLink(env, key, exp, sig))) return new Response("link inválido", { status: 403 });

  const obj = await env.DEMOS.get(key);
  if (!obj) return new Response("demo não está mais guardada", { status: 404 });
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("Content-Length", String(obj.size));
  headers.set("Cache-Control", "private, no-store");
  return new Response(obj.body, { headers });
}

/**
 * Confere com o segredo daqui e, se não bater, pergunta ao site (que tem o
 * DEMO_LINK_SECRET da Vercel). Assim os dois segredos não precisam ser iguais.
 */
async function validLink(env, key, exp, sig) {
  if (env.DEMO_LINK_SECRET && (await sameSig(`${key}:${exp}`, sig, env.DEMO_LINK_SECRET))) return true;
  const q = new URLSearchParams({ key, exp: String(exp), sig });
  const r = await fetch(`${env.SITE_URL}/api/matchzy/demo-link?${q}`);
  return r.status === 204;
}

async function sameSig(data, sig, secret) {
  const k = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(data)));
  const b64 = btoa(String.fromCharCode(...mac)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const a = new TextEncoder().encode(b64);
  const b = new TextEncoder().encode(sig);
  return a.length === b.length && crypto.subtle.timingSafeEqual(a, b);
}
