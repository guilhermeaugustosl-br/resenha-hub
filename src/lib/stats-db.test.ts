import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { checkInAll } from "@/test/checkin";
import { createTestDb } from "@/test/pglite";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { finishMatchTx, roundResultText, saveMapScoreTx } from "./result-db";
import { matchAwards, matchMvpCounts, playerProfile, statsByPlayer } from "./stats-db";
import { drawMapsTx } from "./veto-db";

let db: AnyDb;
const ids: string[] = [];

async function playMatch(scoreA: number, scoreB: number, withStats: boolean) {
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: ids[0], format: "bo1" })
    .returning({ id: schema.lobbies.id });
  for (const p of ids) await joinLobbyTx(db, l.id, p);
  await checkInAll(db, l.id);
  await startBalancingTx(db, l.id);
  await confirmTeamsTx(db, l.id);
  await drawMapsTx(db, l.id);
  const [m] = await db.select().from(schema.matches).where(eq(schema.matches.lobbyId, l.id));
  if (withStats)
    await db.insert(schema.matchPlayerMapStats).values(
      ids.map((playerId, i) => ({
        matchId: m.id,
        mapOrder: 1,
        playerId,
        kills: 10 + i,
        deaths: 10,
        assists: 2,
        damage: 1600 + i * 100,
        headshotKills: 5,
        roundsPlayed: scoreA + scoreB,
        mvps: i % 3,
        k2: 1, // partida com multi-kills gravadas (situação completa)
      })),
    );
  expect((await saveMapScoreTx(db, l.id, 1, scoreA, scoreB)).ok).toBe(true);
  if (withStats)
    // Stats confirmadas: o round_end final está no log (o Rating entra no RP).
    await db.insert(schema.matchzyEvents).values({
      serverMatchId: m.serverMatchId,
      event: "round_end",
      mapNumber: 0,
      bodyHash: `final-${m.id}`,
      result: roundResultText(scoreA + scoreB, 1, scoreA, scoreB, 10),
    });
  expect((await finishMatchTx(db, l.id)).ok).toBe(true);
  return m.id;
}

describe("stats no banco (PGlite)", () => {
  beforeAll(async () => {
    ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
    for (let i = 0; i < 10; i++) {
      const [p] = await db
        .insert(schema.players)
        .values({ nickname: `j${i}` })
        .returning({ id: schema.players.id });
      ids.push(p.id);
    }
    await playMatch(13, 7, true);
    await playMatch(5, 13, false); // placar lançado à mão, sem stats
  }, 60_000);

  it("perfil junta partidas, stats e evolução da nota", async () => {
    const p = (await playerProfile(db, ids[4]))!;
    expect(p.played).toBe(2);
    expect(p.statMatches).toBe(1);
    expect(p.totals).toMatchObject({ kills: 14, deaths: 10, kd: 1.4, adr: 100, hsPct: 35.7, mvps: 1 });
    expect(p.matches).toHaveLength(2);
    expect(p.matches.filter((m) => m.stats)).toHaveLength(1);
    expect(p.matches.every((m) => m.maps.length === 1)).toBe(true);
    expect(p.ratingSeries).toHaveLength(3);
    expect(p.ratingSeries.at(-1)!.rating).toBeCloseTo(p.rating, 5);
    // vitórias batem com o placar do próprio time
    for (const m of p.matches) {
      const [map] = m.maps;
      expect(m.won).toBe(map.scoreMine! > map.scoreTheirs!);
    }
  });

  it("perfil de jogador inexistente ou excluído é null", async () => {
    expect(await playerProfile(db, "00000000-0000-0000-0000-000000000000")).toBeNull();
  });

  it("MVP de partida: um por partida com stats, para o maior Impacto", async () => {
    const c = await matchMvpCounts(db);
    expect([...c.entries()]).toEqual([[ids[9], 1]]); // mais kills e dano; partida sem stats não conta
  });

  it("MVP oficial não conta partida encerrada sem Rating (antecipada ou sem stats finais)", async () => {
    const mp = schema.matchPlayers;
    const saved = await db.select({ m: mp.matchId, p: mp.playerId, f: mp.perfFactor }).from(mp);
    await db.update(mp).set({ perfFactor: null }); // como uma rendição ou stats faltando
    expect([...(await matchMvpCounts(db)).entries()]).toEqual([]);
    for (const r of saved)
      await db
        .update(mp)
        .set({ perfFactor: r.f })
        .where(and(eq(mp.matchId, r.m), eq(mp.playerId, r.p)));
    expect([...(await matchMvpCounts(db)).entries()]).toEqual([[ids[9], 1]]);
  });

  it("B10 partida sem multi-kills: MVP estimado, fora da contagem oficial", async () => {
    const s = schema.matchPlayerMapStats;
    await db.update(s).set({ k2: 0 });
    const a = await matchAwards(db);
    expect([...a.mvps.entries()]).toEqual([]);
    expect([...a.mvpsEstimated.entries()]).toEqual([[ids[9], 1]]);
    expect([...a.situation.values()]).toContain("sem-multikills");
    await db.update(s).set({ k2: 1 });
    const b = await matchAwards(db);
    expect([...b.mvps.entries()]).toEqual([[ids[9], 1]]);
    expect(b.mvpsEstimated.size).toBe(0);
  });

  it("Rating médio: média do Rating de cada partida com stats", async () => {
    const a = await matchAwards(db);
    expect(a.perMatch.size).toBe(1); // a partida sem stats não entra
    const [ratings] = [...a.perMatch.values()];
    expect(a.rating.get(ids[9])).toEqual({ avg: Math.round(ratings.get(ids[9])! * 100) / 100, matches: 1 });
    expect(ratings.get(ids[9])!).toBeGreaterThan(ratings.get(ids[0])!); // mais kills, mais Rating
    // Filtrado por jogador (perfil): mesmo resultado para essa pessoa.
    const own = await matchAwards(db, { playerId: ids[9] });
    expect(own.rating.get(ids[9])).toEqual(a.rating.get(ids[9]));
    expect((await matchAwards(db, { playerId: "00000000-0000-0000-0000-000000000000" })).perMatch.size).toBe(0);
  });

  it("totais por jogador para o ranking ignoram jogador de teste", async () => {
    await db.update(schema.players).set({ isTest: true }).where(eq(schema.players.id, ids[9]));
    const s = await statsByPlayer(db);
    expect(s.size).toBe(9);
    expect(s.get(ids[0])).toMatchObject({ statMatches: 1, totals: { kills: 10, adr: 80 } });
    expect(s.has(ids[9])).toBe(false);
  });
});
