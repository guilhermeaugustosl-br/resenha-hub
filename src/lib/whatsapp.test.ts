import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import type { AnyDb } from "./lobby-db";
import { groupMessages, lobbyGroupText } from "./whatsapp";
import { fetchMessages, onClose, pendingMessages, rememberSent, retryDelay, runRound } from "../../whatsapp-bot/lib.mjs";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ getDb: () => holder.db }));

const SITE = "https://resenha-hub.vercel.app";
const NOW = new Date();
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000);
let db: AnyDb;
let ids: string[];

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  holder.db = db;
  ids = [];
  for (let i = 0; i < 10; i++) {
    const userId = crypto.randomUUID();
    await db.execute(sql`insert into auth.users (id) values (${userId})`);
    const [p] = await db.insert(schema.players).values({ userId, nickname: `jogador${i}` }).returning();
    ids.push(p.id);
  }
});

async function lobby(v: Partial<typeof schema.lobbies.$inferInsert> = {}) {
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: ids[0], createdAt: ago(5), ...v })
    .returning();
  return l;
}

describe("avisos do grupo", () => {
  it("manda lobby aberto com quantas vagas faltam e o link", async () => {
    const l = await lobby();
    await db.insert(schema.lobbyPlayers).values(ids.slice(0, 3).map((playerId) => ({ lobbyId: l.id, playerId })));
    const [m, ...rest] = await groupMessages(db, SITE, NOW);
    expect(rest).toEqual([]);
    expect(m.id).toBe(`lobby:${l.id}`);
    expect(m.text).toContain("Lobby aberto!");
    expect(m.text).toContain("jogador0 abriu. Faltam 7 pessoas.");
    expect(m.text).toContain(`${SITE}/lobbies/${l.id}`);
  });

  it("deixa de fora o que acabou de abrir, o velho, o cancelado e o cheio", async () => {
    await lobby({ createdAt: ago(0.5) });
    await lobby({ createdAt: ago(31) });
    await lobby({ status: "cancelled" });
    const full = await lobby();
    await db.insert(schema.lobbyPlayers).values(ids.map((playerId) => ({ lobbyId: full.id, playerId })));
    expect(await groupMessages(db, SITE, NOW)).toEqual([]);
    await db.delete(schema.lobbyPlayers).where(eq(schema.lobbyPlayers.playerId, ids[9]));
    expect((await groupMessages(db, SITE, NOW))[0].text).toContain("Falta 1 pessoa.");
  });

  it("nick não vira negrito, marcação nem linha nova", () => {
    const text = lobbyGroupText({
      lobbyId: "x", creator: "*Zé*\n@todos", format: "bo3", practice: true, rematch: true,
      scheduledAt: new Date("2026-12-26T00:30:00Z"), free: 2, site: SITE,
    });
    expect(text).toContain("Vai ter mais uma!");
    expect(text).toContain("MD3 de treino");
    expect(text).toContain("21:30");
    expect(text).toContain("\nZé todos abriu.");
    expect(text.split("\n")).toHaveLength(3);
  });
});

describe("rota /api/whatsapp/avisos", () => {
  const TOKEN = "t".repeat(43);
  const call = async (auth?: string) => {
    const { GET } = await import("@/app/api/whatsapp/avisos/route");
    return GET(new Request(`${SITE}/api/whatsapp/avisos`, { headers: auth ? { Authorization: auth } : {} }));
  };

  it("desligada sem token ou com token curto, e fechada para token errado", async () => {
    vi.stubEnv("WHATSAPP_BOT_TOKEN", "");
    expect((await call("Bearer ")).status).toBe(401);
    vi.stubEnv("WHATSAPP_BOT_TOKEN", "curto");
    expect((await call("Bearer curto")).status).toBe(401);
    vi.stubEnv("WHATSAPP_BOT_TOKEN", TOKEN);
    expect((await call()).status).toBe(401);
    expect((await call(`Bearer ${"x".repeat(43)}`)).status).toBe(401);
    vi.unstubAllEnvs();
  });

  it("entrega os avisos com o token certo, sem cache", async () => {
    vi.stubEnv("WHATSAPP_BOT_TOKEN", TOKEN);
    const l = await lobby();
    const res = await call(`Bearer ${TOKEN}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).messages.map((m: { id: string }) => m.id)).toEqual([`lobby:${l.id}`]);
    vi.unstubAllEnvs();
  });
});

describe("robô", () => {
  const body = { messages: [{ id: "a", text: "A" }, { id: "b", text: "B" }] };

  it("manda cada aviso uma vez e ignora o que veio torto", async () => {
    const out: string[] = [];
    const send = async (t: string) => void out.push(t);
    const save = async () => {};
    const r = await runRound({ body, sent: ["a"], send, save });
    expect(out).toEqual(["B"]);
    expect((await runRound({ body, sent: r.sent, send, save })).count).toBe(0);
    expect(pendingMessages({ messages: [null, { id: 1, text: "x" }, { id: "c", text: " " }] }, [])).toEqual([]);
    expect(pendingMessages(null, [])).toEqual([]);
  });

  it("falha no meio: o que saiu fica anotado e o resto vai na próxima", async () => {
    let saved: string[] = [];
    const send = async (t: string) => {
      if (t === "B") throw new Error("caiu");
    };
    await expect(runRound({ body, sent: [], send, save: async (l: string[]) => void (saved = l) })).rejects.toThrow("caiu");
    expect(saved).toEqual(["a"]);
  });

  it("guarda no máximo 500 avisos", () => {
    const many = Array.from({ length: 500 }, (_, i) => String(i));
    expect(rememberSent(many, "novo")).toHaveLength(500);
    expect(rememberSent(many, "novo").at(-1)).toBe("novo");
  });

  it("para quando o número foi bloqueado ou desconectado, e insiste cada vez mais devagar nas quedas", () => {
    expect([401, 403, 411, 440].map(onClose)).toEqual(["stop", "stop", "stop", "stop"]);
    expect([408, 428, 515, undefined].map(onClose)).toEqual(["retry", "retry", "retry", "retry"]);
    expect([0, 1, 2, 20].map(retryDelay)).toEqual([5_000, 10_000, 20_000, 300_000]);
  });

  it("explica erro do site sem derrubar o robô", async () => {
    const ask = (fetchImpl: typeof fetch) => fetchMessages({ site: SITE, token: "x", fetchImpl });
    expect((await ask(async () => new Response("", { status: 401 }))).error).toContain("token");
    expect((await ask(async () => new Response("", { status: 500 }))).error).toContain("500");
    expect((await ask(async () => new Response("<html>"))).error).toBeTruthy();
    expect((await ask(async () => { throw new Error("sem internet"); })).error).toBeTruthy();
    expect((await ask(async () => Response.json(body))).body).toEqual(body);
  });
});
