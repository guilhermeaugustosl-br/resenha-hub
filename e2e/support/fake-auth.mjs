// Imitação mínima do Supabase Auth (GoTrue) só para os testes ponta a ponta.
// O app roda sem nenhuma mudança: o NEXT_PUBLIC_SUPABASE_URL do teste aponta
// para cá. Login com e-mail de auth.users + a senha fixa de teste; o token é
// um JWT HS256 assinado aqui, validado de novo em GET /auth/v1/user.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { connect } from "node:net";
import postgres from "postgres";
import { assertLocal, E2E_PASSWORD } from "./db.mjs";

const PORT = Number(process.env.FAKE_AUTH_PORT ?? 54321);
const DB = process.env.DATABASE_URL;
if (!DB) throw new Error("DATABASE_URL não configurada");
assertLocal(DB);
// Com o Realtime de verdade (e2e/support/realtime.sh) os dois lados usam a mesma chave.
const SECRET = process.env.E2E_JWT_SECRET ?? randomUUID();
const REALTIME = process.env.E2E_REALTIME_URL ? new URL(process.env.E2E_REALTIME_URL) : null;
const sql = postgres(DB, { max: 2 });
// Senhas de quem se cadastrou por convite durante o teste (os semeados usam E2E_PASSWORD).
const passwords = new Map();

const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const sign = (data) => createHmac("sha256", SECRET).update(data).digest("base64url");

function jwt(user) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({
    sub: user.id,
    email: user.email,
    aud: "authenticated",
    role: "authenticated",
    iat: now,
    exp: now + 3600,
    session_id: randomUUID(),
  });
  return `${head}.${body}.${sign(`${head}.${body}`)}`;
}

function verify(token) {
  const [head, body, sig] = String(token).split(".");
  if (!sig) return null;
  const want = Buffer.from(sign(`${head}.${body}`));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const claims = JSON.parse(Buffer.from(body, "base64url").toString());
  return claims.exp > Date.now() / 1000 ? claims : null;
}

const userJson = (u) => ({
  id: u.id,
  aud: "authenticated",
  role: "authenticated",
  email: u.email,
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  identities: [],
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
});

function session(u) {
  return {
    access_token: jwt(u),
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: b64(u.id) + "." + sign(u.id),
    user: userJson(u),
  };
}

const send = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
};
const fail = (res, status, code, msg) =>
  send(res, status, { code: status, error_code: code, msg, error: code, error_description: msg });

async function readJson(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

const buckets = new Set();
const objects = new Map();

async function storage(req, res, url) {
  const p = url.pathname.slice("/storage/v1".length);
  const pub = /^\/object\/public\/([^/]+)\/(.+)$/.exec(p);
  if (req.method === "GET" && pub) {
    const o = objects.get(`${pub[1]}/${pub[2]}`);
    if (!o) return fail(res, 404, "not_found", "Object not found");
    res.writeHead(200, { "content-type": o.type, "access-control-allow-origin": "*" });
    return res.end(o.data);
  }
  if ((req.headers.authorization ?? "") !== `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`)
    return fail(res, 401, "no_authorization", "service role required");
  const bucket = /^\/bucket\/([^/]+)$/.exec(p);
  if (req.method === "GET" && bucket)
    return buckets.has(bucket[1])
      ? send(res, 200, { id: bucket[1], name: bucket[1], public: true })
      : send(res, 404, { statusCode: "404", error: "Bucket not found", message: "Bucket not found" });
  if (req.method === "POST" && p === "/bucket") {
    const body = await readJson(req);
    buckets.add(body.name ?? body.id);
    return send(res, 200, { name: body.name });
  }
  const obj = /^\/object\/([^/]+)\/(.+)$/.exec(p);
  if (req.method === "POST" && obj) {
    if (!buckets.has(obj[1])) return fail(res, 404, "not_found", "Bucket not found");
    const chunks = [];
    for await (const c of req) chunks.push(c);
    objects.set(`${obj[1]}/${obj[2]}`, { type: req.headers["content-type"] ?? "application/octet-stream", data: Buffer.concat(chunks) });
    return send(res, 200, { Key: `${obj[1]}/${obj[2]}` });
  }
  const del = /^\/object\/([^/]+)$/.exec(p);
  if (req.method === "DELETE" && del) {
    const body = await readJson(req);
    for (const k of body.prefixes ?? []) objects.delete(`${del[1]}/${k}`);
    return send(res, 200, []);
  }
  return fail(res, 404, "not_found", `fake-storage: ${req.method} ${p}`);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (url.pathname === "/health") return send(res, 200, { ok: true });

    if (req.method === "POST" && url.pathname === "/auth/v1/token") {
      const body = await readJson(req);
      const grant = url.searchParams.get("grant_type");
      if (grant === "password") {
        const [u] = await sql`select id, email from auth.users where email = ${String(body.email ?? "").toLowerCase()}`;
        if (!u || body.password !== (passwords.get(u.id) ?? E2E_PASSWORD))
          return fail(res, 400, "invalid_credentials", "Invalid login credentials");
        return send(res, 200, session(u));
      }
      if (grant === "refresh_token") {
        const [idPart, sig] = String(body.refresh_token ?? "").split(".");
        const id = Buffer.from(idPart ?? "", "base64url").toString();
        if (!sig || sign(id) !== sig) return fail(res, 400, "refresh_token_not_found", "Invalid Refresh Token");
        const [u] = await sql`select id, email from auth.users where id = ${id}`;
        if (!u) return fail(res, 400, "refresh_token_not_found", "Invalid Refresh Token");
        return send(res, 200, session(u));
      }
      return fail(res, 400, "unsupported_grant_type", "unsupported grant");
    }

    if (req.method === "GET" && url.pathname === "/auth/v1/user") {
      const claims = verify((req.headers.authorization ?? "").replace(/^Bearer /i, ""));
      if (!claims) return fail(res, 401, "bad_jwt", "invalid JWT");
      const [u] = await sql`select id, email from auth.users where id = ${claims.sub}`;
      if (!u) return fail(res, 404, "user_not_found", "User not found");
      return send(res, 200, userJson(u));
    }

    if (req.method === "POST" && url.pathname === "/auth/v1/logout") {
      res.writeHead(204);
      return res.end();
    }

    // Convite por e-mail (pedido de acesso aprovado). Como o SMTP de fábrica do
    // Supabase, só "entrega" para endereços liberados: aqui, @entrega.local.
    if (req.method === "POST" && url.pathname === "/auth/v1/invite") {
      if ((req.headers.authorization ?? "") !== `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`)
        return fail(res, 401, "no_authorization", "service role required");
      const email = String((await readJson(req)).email ?? "").toLowerCase();
      if (!email.endsWith("@entrega.local"))
        return fail(res, 400, "email_address_not_authorized", "Email address not authorized");
      const [u] = await sql`insert into auth.users (id, email, invited_at) values (gen_random_uuid(), ${email}, now()) returning id, email`;
      return send(res, 200, userJson(u));
    }

    // API admin (service_role): o cadastro por convite cria e, se der errado, apaga a conta.
    if (url.pathname.startsWith("/auth/v1/admin/users")) {
      if ((req.headers.authorization ?? "") !== `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`)
        return fail(res, 401, "no_authorization", "service role required");
      if (req.method === "POST" && url.pathname === "/auth/v1/admin/users") {
        const body = await readJson(req);
        const email = String(body.email ?? "").toLowerCase();
        if (String(body.password ?? "").length < 6)
          return fail(res, 422, "weak_password", "Password should be at least 6 characters");
        const [dup] = await sql`select 1 from auth.users where email = ${email}`;
        if (dup) return fail(res, 422, "email_exists", "A user with this email address has already been registered");
        const [u] = await sql`insert into auth.users (id, email) values (gen_random_uuid(), ${email}) returning id, email`;
        passwords.set(u.id, String(body.password));
        return send(res, 200, userJson(u));
      }
      const id = url.pathname.split("/").pop();
      // O deleteUser da biblioteca busca o usuário antes de apagar.
      if (req.method === "GET" && /^[0-9a-f-]{36}$/.test(id)) {
        const [u] = await sql`select id, email from auth.users where id = ${id}`;
        return u ? send(res, 200, userJson(u)) : fail(res, 404, "user_not_found", "User not found");
      }
      if (req.method === "DELETE" && /^[0-9a-f-]{36}$/.test(id)) {
        await sql`delete from auth.users where id = ${id}`;
        passwords.delete(id);
        return send(res, 200, {});
      }
    }

    // Storage (só o bucket de fotos de perfil), em memória.
    if (url.pathname.startsWith("/storage/v1/")) return storage(req, res, url);

    // O resto não existe aqui. Sem E2E_REALTIME_URL, o Realtime também não.
    return fail(res, 404, "not_found", `fake-auth: ${req.method} ${url.pathname}`);
  } catch (e) {
    console.error(e);
    return fail(res, 500, "unexpected_failure", String(e));
  }
});

// Faz o papel do gateway do Supabase: leva o WebSocket ao Realtime, trocando a
// chave pública por um token "anon" assinado. Quem lê o quê segue no token da pessoa.
server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (!REALTIME || url.pathname !== "/realtime/v1/websocket") return socket.destroy();
  const claims = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ role: "anon", exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  url.searchParams.set("apikey", `${claims}.${sign(claims)}`);
  const headers = { ...req.headers, host: "realtime-dev.localhost" };
  const up = connect(Number(REALTIME.port), REALTIME.hostname, () => {
    up.write(
      `GET /socket/websocket${url.search} HTTP/1.1\r\n` +
        Object.entries(headers).map(([k, v]) => `${k}: ${v}\r\n`).join("") +
        "\r\n",
    );
    up.write(head);
    up.pipe(socket).pipe(up);
  });
  up.on("error", () => socket.destroy());
  socket.on("error", () => up.destroy());
  up.on("close", () => socket.destroy());
  socket.on("close", () => up.destroy());
});

server.listen(PORT, "127.0.0.1", () => console.log(`fake-auth em http://127.0.0.1:${PORT}`));
