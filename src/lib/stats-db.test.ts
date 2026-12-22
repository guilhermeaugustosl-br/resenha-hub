import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { checkInAll } from "@/test/checkin";
import { createTestDb } from "@/test/pglite";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { finishMatchTx, roundResultText, saveMapScoreTx } from "./result-db";
import {
  matchAwards,
  matchMvpCounts,
  newestFirst,
  playerProfile,
  RATING_MIN_MATCHES,
  statsByPlayer,
  summarizeRating,
  weightedRating,
} from "./stats-db";
import { pickHighlights } from "./stats";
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
        mvps: i % 3 === 1 ? 1 : 0,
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

  it("B10/C4 partida sem multi-kills: MVP estimado, mas entra na média com multi-kills estimados", async () => {
    const s = schema.matchPlayerMapStats;
    await db.update(s).set({ k2: 0 });
    const a = await matchAwards(db);
    expect(a.rating.get(ids[9])).toMatchObject({ valid: 1 }); // conta na média (decisão do Gui, 22/12)
    expect(a.perMatch.size).toBe(1);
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
    expect(a.rating.get(ids[9])).toMatchObject({
      avg: Math.round(ratings.get(ids[9])! * 100) / 100,
      matches: 1,
      valid: 1,
      eligible: false, // 1 de 5
      formMatches: 1,
    });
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

describe("Rating médio ponderado, últimas 20, mínimo de 5 e forma recente (PR C)", () => {
  const e = (rating: number, rounds = 20) => ({ rating, rounds });

  it("C1 média ponderada pelos rounds do jogador: 30 rounds a 1,50 e 16 a 0,50 dá 1,15", () => {
    expect(weightedRating([e(1.5, 30), e(0.5, 16)])).toBe(1.15); // e não 1,00
    expect(weightedRating([])).toBeNull();
    // MD3 com participação parcial: o peso é a soma dos rounds dele (44), não os 66 da série.
    expect(weightedRating([e(1.2, 44), e(0.8, 22)])).toBe(1.07);
  });

  it("C2 com 21 válidas, a mais antiga sai da média", () => {
    const list = [...Array.from({ length: 20 }, () => e(1)), e(3)]; // a última é a mais antiga
    const r = summarizeRating(list)!;
    expect([r.avg, r.matches, r.valid]).toEqual([1, 20, 21]);
  });

  it("C3 forma recente: as 5 mais recentes", () => {
    const r = summarizeRating([e(2), e(2), e(2), e(2), e(2), e(0.5), e(0.5)])!;
    expect([r.form, r.formMatches]).toEqual([2, 5]);
    expect(r.avg).toBe(1.57);
  });

  it("C5/C6 4 válidas: provisório; 5: elegível", () => {
    expect(RATING_MIN_MATCHES).toBe(5);
    expect(summarizeRating([e(1), e(1), e(1), e(1)])).toMatchObject({ eligible: false, valid: 4, formMatches: 4 });
    expect(summarizeRating([e(1), e(1), e(1), e(1), e(1)])).toMatchObject({ eligible: true, valid: 5 });
  });

  it("C7 ninguém elegível: o card Maior Rating não aparece", () => {
    const totals = { kills: 50, deaths: 40, assists: 5, damage: 6000, headshotKills: 20, rounds: 60, mvps: 0, kd: 1.25, adr: 100, hsPct: 40 };
    const base = { id: "a", nickname: "a", statMatches: 4, wins: 2, totals, matchMvps: 0 };
    expect(pickHighlights([{ ...base, avgRating: null }]).some((h) => h.key === "rating")).toBe(false);
    expect(pickHighlights([{ ...base, avgRating: 1.3 }]).some((h) => h.key === "rating")).toBe(true);
    // C9: K/D, ADR e HS% seguem com o mínimo de 3 partidas com stats.
    expect(pickHighlights([{ ...base, avgRating: null }]).map((h) => h.key)).toEqual(
      expect.arrayContaining(["kd", "adr", "hsPct"]),
    );
  });
});

describe("ordem cronológica determinística da janela do Rating", () => {
  const w = (finishedAt: number | null, createdAt: number, matchId: string) => ({ finishedAt, createdAt, matchId });

  it("finished_at DESC, depois created_at DESC, depois o id; sem finished_at vai para o fim", () => {
    const list = [
      w(100, 1, "a"),
      w(200, 1, "b"),
      w(200, 5, "c"), // mesmo finished_at que b: desempata pelo created_at
      w(200, 5, "d"), // mesmo finished_at e created_at que c: desempata pelo id
      w(null, 9, "e"), // sem finished_at: fim da fila, mesmo criada por último
      w(null, 3, "f"),
    ];
    const order = (xs: typeof list) => [...xs].sort(newestFirst).map((x) => x.matchId);
    expect(order(list)).toEqual(["d", "c", "b", "a", "e", "f"]);
    // Determinística: qualquer ordem de entrada dá o mesmo resultado.
    expect(order([...list].reverse())).toEqual(order(list));
    expect(order([list[3], list[5], list[0], list[2], list[4], list[1]])).toEqual(order(list));
  });

  describe("no banco (6 partidas válidas do mesmo jogador)", () => {
    const m = schema.matches;
    let matchIds: string[] = [];
    const T = new Date("2026-12-20T22:00:00Z");

    beforeAll(async () => {
      ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
      ids.length = 0;
      for (let i = 0; i < 10; i++) {
        const [p] = await db.insert(schema.players).values({ nickname: `o${i}` }).returning({ id: schema.players.id });
        ids.push(p.id);
      }
      matchIds = [];
      for (let i = 0; i < 6; i++) matchIds.push(await playMatch(13, 7, true));
      // Rating diferente em cada partida para o jogador 9 (mais kills nas mais novas).
      for (const [i, id] of matchIds.entries())
        await db
          .update(schema.matchPlayerMapStats)
          .set({ kills: 5 + i * 4 })
          .where(and(eq(schema.matchPlayerMapStats.matchId, id), eq(schema.matchPlayerMapStats.playerId, ids[9])));
    }, 120_000);

    const form = async () => (await matchAwards(db)).rating.get(ids[9])!;
    const expected = async (pick: number[]) => {
      const per = (await matchAwards(db)).perMatch;
      return weightedRating(pick.map((i) => ({ rating: per.get(matchIds[i])!.get(ids[9])!, rounds: 20 })));
    };

    it("mesmo finished_at em todas: a forma recente usa as 5 de created_at mais novo", async () => {
      for (const [i, id] of matchIds.entries())
        await db.update(m).set({ finishedAt: T, createdAt: new Date(T.getTime() + i * 1000) }).where(eq(m.id, id));
      const r = await form();
      expect([r.valid, r.formMatches]).toEqual([6, 5]);
      expect(r.form).toBe(await expected([1, 2, 3, 4, 5])); // a criada primeiro (0) fica de fora
    });

    it("partida sem finished_at conta como a mais antiga, sem virar timestamp zero escondido", async () => {
      await db.update(m).set({ finishedAt: null }).where(eq(m.id, matchIds[5]));
      const r = await form();
      expect(r.valid).toBe(6); // continua válida (as regras de validade não mudam)
      expect(r.form).toBe(await expected([0, 1, 2, 3, 4])); // a sem data sai da janela das 5
      await db.update(m).set({ finishedAt: T }).where(eq(m.id, matchIds[5]));
    });
  });
});
