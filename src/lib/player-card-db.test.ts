import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { checkInAll } from "@/test/checkin";
import { createTestDb } from "@/test/pglite";
import { correctMatchTx } from "./correction-db";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { patenteDe } from "./patentes-db";
import { playerCards } from "./player-card-db";
import { finishMatchTx, saveMapScoreTx } from "./result-db";
import { playerProfile } from "./stats-db";
import { drawMapsTx } from "./veto-db";

let db: AnyDb;
let client: { query: (...a: unknown[]) => unknown };
const ids: string[] = [];
let novato: string;

async function playMatch(opts: { stats: boolean; practice?: boolean; kills?: number }) {
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: ids[0], format: "bo1", practice: opts.practice ?? false })
    .returning({ id: schema.lobbies.id });
  for (const p of ids) await joinLobbyTx(db, l.id, p);
  await checkInAll(db, l.id);
  await startBalancingTx(db, l.id);
  await confirmTeamsTx(db, l.id);
  await drawMapsTx(db, l.id);
  const [m] = await db.select().from(schema.matches).where(eq(schema.matches.lobbyId, l.id));
  if (opts.stats)
    await db.insert(schema.matchPlayerMapStats).values(
      ids.map((playerId, i) => ({
        matchId: m.id,
        mapOrder: 1,
        playerId,
        kills: (opts.kills ?? 10) + i,
        deaths: 12,
        assists: 2,
        damage: 1500 + i * 120,
        headshotKills: 6,
        roundsPlayed: 20,
        mvps: i % 2,
      })),
    );
  expect((await saveMapScoreTx(db, l.id, 1, 13, 7)).ok).toBe(true);
  expect((await finishMatchTx(db, l.id)).ok).toBe(true);
  return m.id;
}

describe("card de stats do jogador (PGlite)", () => {
  beforeAll(async () => {
    const t = await createTestDb();
    db = t.db as unknown as AnyDb;
    client = t.client as unknown as typeof client;
    for (let i = 0; i < 10; i++) {
      const [p] = await db.insert(schema.players).values({ nickname: `j${i}` }).returning({ id: schema.players.id });
      ids.push(p.id);
    }
    await db.update(schema.players).set({ csRoleMain: "awper", csRoleAlt: "support" }).where(eq(schema.players.id, ids[0]));
    await playMatch({ stats: true });
    await playMatch({ stats: false }); // placar à mão: conta partida, não conta K/D
    await playMatch({ stats: true, practice: true, kills: 40 }); // treino: fora
    const voided = await playMatch({ stats: true, kills: 40 }); // anulada: fora
    expect((await correctMatchTx(db, voided, { kind: "void" }, ids[0], "teste de anulação")).ok).toBe(true);
    const [n] = await db.insert(schema.players).values({ nickname: "novato" }).returning({ id: schema.players.id });
    novato = n.id;
  }, 90_000);

  it("bate com o perfil (mesmos números em todas as telas)", async () => {
    const cards = await playerCards(db, [...ids, novato]);
    for (const id of ids) {
      const prof = (await playerProfile(db, id))!;
      const card = cards.get(id)!;
      expect(card.rating).toBeCloseTo(prof.rating, 10);
      expect(card.played).toBe(prof.played);
      expect(card.wins).toBe(prof.wins);
      expect(card.statMatches).toBe(prof.statMatches);
      expect(card.totals).toEqual(prof.totals);
      expect(card.roles).toEqual(prof.roles);
      expect(card.patente).toEqual(await patenteDe(db, id));
    }
  });

  it("ignora treino e partida anulada; só partidas válidas", async () => {
    const card = (await playerCards(db, [ids[0]])).get(ids[0])!;
    expect(card.played).toBe(2);
    expect(card.statMatches).toBe(1);
    expect(card.totals.kills).toBe(10);
    expect(card.roles).toEqual({ main: "awper", alt: "support" });
  });

  it("jogador sem partidas: zeros e nada inventado", async () => {
    const card = (await playerCards(db, [novato])).get(novato)!;
    expect(card).toMatchObject({ played: 0, wins: 0, statMatches: 0, roles: { main: null, alt: null } });
    expect(card.totals.kd).toBeNull();
    expect(card.totals.adr).toBeNull();
    expect(card.totals.hsPct).toBeNull();
    expect(card.patente).toMatchObject({ kind: "calibrando" });
  });

  it("número de consultas não cresce com o número de jogadores", async () => {
    const spy = vi.spyOn(client, "query");
    await playerCards(db, [ids[0]]);
    const one = spy.mock.calls.length;
    spy.mockClear();
    await playerCards(db, [...ids, novato]);
    const all = spy.mock.calls.length;
    spy.mockRestore();
    expect(one).toBeGreaterThan(0);
    expect(all).toBe(one);
    expect(await playerCards(db, [])).toEqual(new Map());
  });

  it("o banco recusa secundária igual à principal ou sem principal", async () => {
    const p = schema.players;
    await expect(db.update(p).set({ csRoleMain: "igl", csRoleAlt: "igl" }).where(eq(p.id, ids[1]))).rejects.toThrow();
    await expect(db.update(p).set({ csRoleMain: null, csRoleAlt: "igl" }).where(eq(p.id, ids[1]))).rejects.toThrow();
  });
});
