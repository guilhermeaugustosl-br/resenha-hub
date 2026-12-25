import { gunzipSync } from "node:zlib";
import type { PGlite } from "@electric-sql/pglite";
import { Decrypter, generateIdentity, identityToRecipient } from "age-encryption";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { backupLate } from "./backup";
import type { AnyDb } from "./lobby-db";

const h = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/db", () => ({ getDb: () => h.db }));
const { GET, POST } = await import("@/app/api/backup/route");

const TOKEN = "t".repeat(40);
const U1 = "00000000-0000-4000-8000-000000000001";
let db: AnyDb;
let client: PGlite;
let identity: string;

const call = (method: "GET" | "POST", token = TOKEN, body?: unknown) =>
  new Request("https://hub.test/api/backup", {
    method,
    headers: { authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const IDENTITIES = `create table auth.identities (id uuid primary key, user_id uuid, identity_data jsonb,
  email text generated always as (lower(identity_data->>'email')) stored)`;

beforeEach(async () => {
  const t = await createTestDb();
  db = t.db as unknown as AnyDb;
  client = t.client;
  h.db = db;
  await client.exec(IDENTITIES);
  identity = await generateIdentity();
  vi.stubEnv("BACKUP_TOKEN", TOKEN);
  vi.stubEnv("BACKUP_RECIPIENT", await identityToRecipient(identity));
});

async function open(res: Response, key = identity) {
  const d = new Decrypter();
  d.addIdentity(key);
  return gunzipSync(await d.decrypt(new Uint8Array(await res.arrayBuffer()))).toString();
}

/** Conteúdo de cada tabela do site, para comparar dois bancos. */
async function snapshot(c: PGlite) {
  const { rows } = await c.query<{ t: string }>(
    "select tablename as t from pg_tables where schemaname = 'public' and tablename <> 'login_attempts' order by 1",
  );
  const all: Record<string, string> = {};
  for (const { t } of rows) {
    const r = await c.query<{ d: string }>(`select coalesce(json_agg(x order by x::text)::text, '') as d from public."${t}" x`);
    all[t] = r.rows[0].d;
  }
  return all;
}

describe("backup do banco", () => {
  it("restaura tudo igual num banco novo, inclusive texto malicioso, e a numeração continua", async () => {
    const nick = `Z'); -- $$ \\ "ç`;
    await client.query("insert into auth.users (id, email) values ($1, 'ze@exemplo.com')", [U1]);
    await client.query("insert into auth.identities (id, user_id, identity_data) values ($1, $1, $2)", [
      U1,
      { email: "ZE@exemplo.com" },
    ]);
    const [p] = await db
      .insert(schema.players)
      .values({ userId: U1, nickname: nick, role: "admin", ratingMu: 25.123456789012345, ratingSigma: 8.1 })
      .returning();
    await db.insert(schema.auditLog).values([
      { actorId: p.id, action: "a.b", entity: "x", data: { texto: nick, n: [1, null] } },
      { actorId: null, action: "a.c", entity: "x" },
    ]);

    const res = await GET(call("GET"));
    expect(res.status).toBe(200);
    const dump = await open(res);

    const other = await createTestDb();
    await other.client.exec(IDENTITIES);
    await other.client.exec(dump);
    expect(await snapshot(other.client)).toEqual(await snapshot(client));
    expect((await other.client.query("select email from auth.identities")).rows).toEqual([{ email: "ze@exemplo.com" }]);
    // Registro novo não repete id.
    await other.db.insert(schema.auditLog).values({ actorId: null, action: "a.d", entity: "x" });
    // Restaurar por cima do que já existe também funciona.
    await other.client.exec(dump);
    expect(await snapshot(other.client)).toEqual(await snapshot(client));
  });

  it("só abre com a chave certa e não deixa nada legível no arquivo", async () => {
    await client.query("insert into auth.users (id, email) values ($1, 'segredo@exemplo.com')", [U1]);
    const res = await GET(call("GET"));
    const text = Buffer.from(await res.clone().arrayBuffer()).toString("latin1");
    expect(text.startsWith("age-encryption.org/v1")).toBe(true);
    expect(text).not.toContain("segredo");
    await expect(open(res, await generateIdentity())).rejects.toThrow();
  });

  it("nega sem o token certo e fica desligado sem as variáveis", async () => {
    expect((await GET(call("GET", "errado"))).status).toBe(401);
    expect((await POST(call("POST", "errado", { key: "a", size: 1 }))).status).toBe(401);
    vi.stubEnv("BACKUP_RECIPIENT", "");
    expect((await GET(call("GET"))).status).toBe(401);
    vi.stubEnv("BACKUP_TOKEN", "");
    expect((await GET(call("GET", ""))).status).toBe(401);
    expect(await backupLate(db)).toBe(false);
  });

  it("avisa atraso até o Worker confirmar, e de novo depois de 36 h", async () => {
    expect(await backupLate(db)).toBe(true);
    expect((await POST(call("POST", TOKEN, { key: "x y", size: 1 }))).status).toBe(400);
    expect((await POST(call("POST", TOKEN, { key: "resenha-hub-2026-12-26.sql.gz.age", size: 900 }))).status).toBe(200);
    expect(await backupLate(db)).toBe(false);
    await client.exec("update audit_log set created_at = now() - interval '37 hours'");
    expect(await backupLate(db)).toBe(true);
  });
});
