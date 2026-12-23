/**
 * Rotas que o servidor de CS2 chama sem login: só passam com o token certo
 * da partida, e eventos de partida fora de jogo não mexem em nada.
 */
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { matchToken } from "@/lib/crypto";
import { joinLobbyTx, type AnyDb } from "@/lib/lobby-db";
import { confirmTeamsTx, startBalancingTx } from "@/lib/match-db";
import { TOKEN_HEADER } from "@/lib/matchzy";
import { drawMapsTx } from "@/lib/veto-db";
import { checkInAll } from "@/test/checkin";
import { createTestDb } from "@/test/pglite";

const h = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("server-only", () => ({}));
// Fora do Next não existe "depois da resposta": roda na hora (sem TS cadastrado, não faz nada).
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (job: () => unknown) => void job(),
}));
vi.mock("@/db", async () => ({
  getDb: () => h.db,
  schema: await import("@/db/schema"),
}));

const { POST } = await import("./events/route");
const { GET } = await import("./match/[id]/route");

const KEY = "chave-de-teste-com-mais-de-32-caracteres!!";
let db: AnyDb;
let lobbyId: string;
let serverMatchId: number;

beforeAll(() => {
  vi.stubEnv("SECRETS_KEY", KEY);
});

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  h.db = db;
  const ids: string[] = [];
  for (let i = 0; i < 10; i++) {
    const [p] = await db
      .insert(schema.players)
      .values({ nickname: `j${i}`, steamId64: `765611900000000${String(i).padStart(2, "0")}` })
      .returning({ id: schema.players.id });
    ids.push(p.id);
  }
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: ids[0], format: "bo1" })
    .returning({ id: schema.lobbies.id });
  lobbyId = l.id;
  for (const p of ids) await joinLobbyTx(db, lobbyId, p);
  await checkInAll(db, lobbyId);
  await startBalancingTx(db, lobbyId);
  await confirmTeamsTx(db, lobbyId);
  await drawMapsTx(db, lobbyId);
  const [m] = await db.select().from(schema.matches).where(eq(schema.matches.lobbyId, lobbyId));
  serverMatchId = m.serverMatchId;
}, 30_000);

const event = (body: unknown, token?: string) =>
  POST(
    new Request("https://resenha.test/api/matchzy/events", {
      method: "POST",
      headers: token === undefined ? {} : { [TOKEN_HEADER]: token },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

const mapResult = (matchid: unknown, a = 13, b = 7) => ({
  event: "map_result",
  matchid,
  map_number: 0,
  team1: { score: a, players: [] },
  team2: { score: b, players: [] },
  winner: { team: a > b ? "team1" : "team2" },
});

const score = async () => {
  const [m] = await db.select().from(schema.matches).where(eq(schema.matches.lobbyId, lobbyId));
  const [mm] = await db.select().from(schema.matchMaps).where(eq(schema.matchMaps.matchId, m.id));
  return [mm.scoreA, mm.scoreB];
};

describe("POST /api/matchzy/events", () => {
  it("sem token, token errado ou token de outra partida: 401 e nada muda", async () => {
    expect((await event(mapResult(serverMatchId))).status).toBe(401);
    expect((await event(mapResult(serverMatchId), "chute")).status).toBe(401);
    expect(
      (await event(mapResult(serverMatchId), matchToken(serverMatchId + 1, KEY))).status,
    ).toBe(401);
    // Token feito com outra chave não vale.
    expect(
      (await event(mapResult(serverMatchId), matchToken(serverMatchId, "x".repeat(40)))).status,
    ).toBe(401);
    expect(await score()).toEqual([null, null]);
  });

  it("matchid inválido é recusado antes de olhar o resto", async () => {
    for (const id of [0, -1, "abc", 1.5, null])
      expect((await event(mapResult(id), "x")).status).toBe(401);
  });

  it("JSON quebrado: 400; corpo gigante: 413", async () => {
    expect((await event("{nao é json", "x")).status).toBe(400);
    expect((await event("x".repeat(256_001), "x")).status).toBe(413);
  });

  it("com o token certo grava o placar", async () => {
    const r = await event(mapResult(serverMatchId), matchToken(serverMatchId, KEY));
    expect(r.status).toBe(200);
    expect(await score()).toEqual([13, 7]);
  });

  it("o mesmo evento duas vezes é aplicado uma vez só e fica no log", async () => {
    const tok = matchToken(serverMatchId, KEY);
    const body = mapResult(serverMatchId, 13, 11);
    expect(await (await event(body, tok)).json()).toMatchObject({ ok: true, result: expect.stringMatching(/13 x 11/) });
    expect(await (await event(body, tok)).json()).toMatchObject({ ok: true, duplicate: true });
    const log = await db.select().from(schema.matchzyEvents);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ event: "map_result", mapNumber: 0, serverMatchId });
    expect(log[0].result).toMatch(/13 x 11/);
    expect(log[0].payload).not.toBeNull();
    const [m] = await db.select().from(schema.matches).where(eq(schema.matches.lobbyId, lobbyId));
    expect(m.serverEventAt).not.toBeNull();
  });

  it("round_end atualiza o placar ao vivo e guarda o corpo (KAST e Swing)", async () => {
    const tok = matchToken(serverMatchId, KEY);
    const r = await event(
      {
        event: "round_end",
        matchid: serverMatchId,
        map_number: 0,
        round_number: 5,
        team1: { score: 3, players: [] },
        team2: { score: 2, players: [] },
      },
      tok,
    );
    expect(r.status).toBe(200);
    const [m] = await db.select().from(schema.matches).where(eq(schema.matches.lobbyId, lobbyId));
    expect([m.liveMap, m.liveRound, m.liveScoreA, m.liveScoreB]).toEqual([1, 5, 3, 2]);
    const [log] = await db.select().from(schema.matchzyEvents);
    expect(log.payload).toMatchObject({ event: "round_end", round_number: 5 });
    expect(log.roundNumber).toBe(5);
  });

  it("evento que o site não usa é aceito e ignorado", async () => {
    const r = await event(
      { event: "player_say", matchid: serverMatchId },
      matchToken(serverMatchId, KEY),
    );
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ignored: "player_say" });
  });

  it("evento mal formado com token certo: 400", async () => {
    const r = await event(
      { event: "map_result", matchid: serverMatchId },
      matchToken(serverMatchId, KEY),
    );
    expect(r.status).toBe(400);
  });

  it("partida cancelada não aceita placar (token antigo não reabre nada)", async () => {
    await db.update(schema.lobbies).set({ status: "cancelled" }).where(eq(schema.lobbies.id, lobbyId));
    const r = await event(mapResult(serverMatchId), matchToken(serverMatchId, KEY));
    expect(await r.json()).toMatchObject({ result: "partida não está em jogo" });
    expect(await score()).toEqual([null, null]);
  });
});

describe("GET /api/matchzy/match/[id]", () => {
  const get = (id: string, token?: string) =>
    GET(
      new Request(`https://resenha.test/api/matchzy/match/${id}`, {
        headers: token === undefined ? {} : { [TOKEN_HEADER]: token },
      }),
      { params: Promise.resolve({ id }) } as never,
    );

  it("sem token ou com token de outra partida: 401, sem vazar jogadores", async () => {
    for (const t of [undefined, "", matchToken(serverMatchId + 1, KEY)]) {
      const r = await get(String(serverMatchId), t);
      expect(r.status).toBe(401);
      expect(await r.text()).not.toContain("7656119");
    }
  });

  it("id inválido: 400", async () => {
    expect((await get("abc", "x")).status).toBe(400);
    expect((await get("-3", "x")).status).toBe(400);
  });

  it("com token certo devolve a config sem cache", async () => {
    const r = await get(String(serverMatchId), matchToken(serverMatchId, KEY));
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const cfg = await r.json();
    expect(cfg.matchid).toBe(serverMatchId);
  });

  it("partida que não está em jogo: 409", async () => {
    await db.update(schema.lobbies).set({ status: "finished" }).where(eq(schema.lobbies.id, lobbyId));
    const r = await get(String(serverMatchId), matchToken(serverMatchId, KEY));
    expect(r.status).toBe(409);
  });
});
