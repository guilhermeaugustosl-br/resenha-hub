/**
 * Receptor das demos do RESENHA HUB (Supabase Edge Function, plano grátis).
 *
 * O MatchZy manda a demo (POST, corpo bruto) no fim de cada mapa. Esta função
 * confere o token da partida com o site, repassa o arquivo em partes para o
 * Cloudflare R2 (upload multipart da API S3) sem guardar tudo na memória e
 * avisa o site. Existe porque o Worker grátis do Cloudflare recusa envio
 * acima de 100 MB, e uma partida inteira passa disso.
 *
 * Deploy SEM verificação de JWT (o MatchZy só manda um header próprio).
 * Chaves do R2: segredos da função (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
 * R2_SECRET_ACCESS_KEY) ou, sem eles, o Vault do banco (r2_account_id,
 * r2_access_key_id, r2_secret_access_key), lido com SUPABASE_DB_URL.
 * R2_BUCKET (padrão resenha-demos) e SITE_URL (padrão o link oficial).
 */
import { AwsClient } from "npm:aws4fetch@1.0.20";
import postgres from "npm:postgres@3.4.5";

const TOKEN_HEADER = "X-Resenha-Token";
// O R2 exige partes do mesmo tamanho (menos a última), com 5 MB no mínimo.
const PART = 16 * 1024 * 1024;

const env = (k: string, fallback = "") => Deno.env.get(k)?.trim() || fallback;
const SITE_URL = env("SITE_URL", "https://resenha-hub.vercel.app");
const BUCKET = env("R2_BUCKET", "resenha-demos");

type R2 = { client: AwsClient; endpoint: string };
let cached: R2 | null = null;

async function r2(): Promise<R2> {
  if (cached) return cached;
  let account = env("R2_ACCOUNT_ID");
  let keyId = env("R2_ACCESS_KEY_ID");
  let secret = env("R2_SECRET_ACCESS_KEY");
  if (!keyId || !secret || (!account && !env("R2_ENDPOINT"))) {
    const sql = postgres(env("SUPABASE_DB_URL"), { max: 1, prepare: false });
    try {
      const rows = await sql<{ name: string; decrypted_secret: string }[]>`
        select name, decrypted_secret from vault.decrypted_secrets
        where name in ('r2_account_id', 'r2_access_key_id', 'r2_secret_access_key')`;
      const v = Object.fromEntries(rows.map((r) => [r.name, r.decrypted_secret.trim()]));
      account ||= v.r2_account_id ?? "";
      keyId ||= v.r2_access_key_id ?? "";
      secret ||= v.r2_secret_access_key ?? "";
    } finally {
      await sql.end();
    }
  }
  if (!keyId || !secret || (!account && !env("R2_ENDPOINT")))
    throw new Error("chaves do R2 não configuradas");
  cached = {
    client: new AwsClient({ accessKeyId: keyId, secretAccessKey: secret, service: "s3", region: "auto" }),
    endpoint: env("R2_ENDPOINT", `https://${account}.r2.cloudflarestorage.com`),
  };
  return cached;
}

function site(token: string, body: Record<string, unknown>) {
  return fetch(`${SITE_URL}/api/matchzy/demo`, {
    method: "POST",
    headers: { "Content-Type": "application/json", [TOKEN_HEADER]: token },
    body: JSON.stringify(body),
  });
}

async function ok(res: Response, what: string) {
  if (!res.ok) throw new Error(`${what}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res;
}

/** Lê o corpo em blocos de PART bytes (o último pode ser menor). */
async function* parts(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  let buf = new Uint8Array(PART);
  let len = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    let off = 0;
    while (off < value.length) {
      const n = Math.min(PART - len, value.length - off);
      buf.set(value.subarray(off, off + n), len);
      len += n;
      off += n;
      if (len === PART) {
        yield buf;
        buf = new Uint8Array(PART);
        len = 0;
      }
    }
  }
  if (len > 0) yield buf.subarray(0, len);
}

async function upload(key: string, body: ReadableStream<Uint8Array>): Promise<number> {
  const t0 = Date.now();
  const secs = () => ((Date.now() - t0) / 1000).toFixed(0);
  const { client, endpoint } = await r2();
  const url = `${endpoint}/${BUCKET}/${key}`;
  const created = await ok(
    await client.fetch(`${url}?uploads`, {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="resenha-${key.replace(/[^a-z0-9-]/gi, "_")}.dem"`,
      },
    }),
    "abrir upload",
  );
  const uploadId = (await created.text()).match(/<UploadId>([^<]+)<\/UploadId>/)?.[1];
  if (!uploadId) throw new Error("R2 não devolveu UploadId");
  const q = `uploadId=${encodeURIComponent(uploadId)}`;

  const etags: string[] = [];
  let size = 0;
  try {
    // Uma parte subindo enquanto a próxima é lida do MatchZy.
    let pending: Promise<void> | null = null;
    let n = 0;
    for await (const chunk of parts(body)) {
      const partNumber = ++n;
      size += chunk.length;
      if (pending) await pending;
      pending = client
        .fetch(`${url}?partNumber=${partNumber}&${q}`, {
          method: "PUT",
          body: chunk,
          // Header explícito: o aws4fetch não copia o corpo antes de assinar.
          headers: { "X-Amz-Content-Sha256": "UNSIGNED-PAYLOAD" },
        })
        .then((r) => ok(r, `parte ${partNumber}`))
        .then((r) => {
          etags[partNumber - 1] = r.headers.get("ETag") ?? "";
          console.log(`${key}: parte ${partNumber}, ${size} bytes em ${secs()} s`);
        });
    }
    if (pending) await pending;
    if (!etags.length) throw new Error("demo vazia");

    const xml =
      "<CompleteMultipartUpload>" +
      etags.map((e, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>${e}</ETag></Part>`).join("") +
      "</CompleteMultipartUpload>";
    await ok(await client.fetch(`${url}?${q}`, { method: "POST", body: xml }), "fechar upload");
    return size;
  } catch (e) {
    await client.fetch(`${url}?${q}`, { method: "DELETE" }).catch(() => {});
    throw e;
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST" || !req.body) return new Response("não encontrado", { status: 404 });
  const token = req.headers.get(TOKEN_HEADER) ?? "";
  const matchid = Number(req.headers.get("MatchZy-MatchId"));
  const map = Number(req.headers.get("MatchZy-MapNumber"));
  if (!token) return new Response("não autorizado", { status: 401 });

  // O site decide se o token vale (e devolve a chave); nada é gravado antes.
  const check = await site(token, { matchid, map, check: true });
  if (!check.ok) return new Response("não autorizado", { status: check.status });
  const { key } = await check.json();
  console.log(`demo ${key}: recebendo (${req.headers.get("Content-Length") ?? "?"} bytes)`);

  try {
    const size = await upload(key, req.body);
    const done = await site(token, { matchid, map, size });
    console.log(`demo ${key}: ${size} bytes, site ${done.status}`);
    return new Response(done.ok ? "ok" : "gravado, mas o site não registrou", {
      status: done.ok ? 200 : 502,
    });
  } catch (e) {
    console.error(`demo ${key}: ${e instanceof Error ? e.message : e}`);
    return new Response("falha ao gravar a demo", { status: 502 });
  }
});
