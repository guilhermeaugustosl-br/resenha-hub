import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { checkInAll } from "@/test/checkin";
import { createTestDb } from "@/test/pglite";
import { parseFilters, scoreboard } from "./history";
import { historyFilterOptions, listFinishedMatches, matchDetail } from "./history-db";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { checkInAll } from "@/test/checkin";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { finishMatchTx, saveMapScoreTx } from "./result-db";
import { drawMapsTx } from "./veto-db";

let db: AnyDb;
const ids: string[] = [];

/** Cria um lobby com os 10 jogadores, sorteia mapas e (opcional) encerra. */
async function playMatch(format: "bo1" | "bo3", finish: boolean) {
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: ids[0], format })
    .returning({ id: schema.lobbies.id });
  for (const p of ids) await joinLobbyTx(db, l.id, p);
  await checkInAll(db, l.id);
  await startBalancingTx(db, l.id);
  await confirmTeamsTx(db, l.id);
  await drawMapsTx(db, l.id);
  const [match] = await db
    .select()
    .from(schema.matches)
    .where(eq(schema.matches.lobbyId, l.id));
  if (finish) {
    await saveMapScoreTx(db, l.id, 1, 13, 9);
    if (format === "bo3") await saveMapScoreTx(db, l.id, 2, 13, 11);
    expect((await finishMatchTx(db, l.id)).ok).toBe(true);
  }
  return match.id;
}

let bo3: string;
let bo1: string;
let live: string;

beforeAll(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  for (let i = 0; i < 11; i++) {
    const [p] = await db
      .insert(schema.players)
      .values({ nickname: `j${i}` })
      .returning({ id: schema.players.id });
    ids.push(p.id);
  }
  const outsider = ids.pop()!;
  bo3 = await playMatch("bo3", true);
  bo1 = await playMatch("bo1", true);
  live = await playMatch("bo1", false);
  // bo1 terminou "ontem" para testar o filtro de data.
  await db
    .update(schema.matches)
    .set({ finishedAt: new Date("2026-12-01T15:00:00Z") })
    .where(eq(schema.matches.id, bo1));
  // Stats do MatchZy no mapa 1 da MD3 para um jogador.
  await db.insert(schema.matchPlayerMapStats).values({
    matchId: bo3,
    mapOrder: 1,
    playerId: ids[0],
    kills: 20,
    deaths: 10,
    assists: 4,
    damage: 2200,
    headshotKills: 10,
    roundsPlayed: 22,
    mvps: 3,
  });
  ids.push(outsider);
}, 60_000);

describe("histórico de partidas (PGlite)", () => {
  it("lista só as encerradas, mais recentes primeiro", async () => {
    const r = await listFinishedMatches(db, parseFilters({}));
    expect(r.items.map((i) => i.id)).toEqual([bo3, bo1]);
    expect(r.hasMore).toBe(false);
    expect(r.items[0].maps).toHaveLength(3);
    expect(r.items[0].maps[0]).toMatchObject({ order: 1, scoreA: 13, scoreB: 9 });
    expect(r.items[0].winner).toBe("A");
    expect(r.items.map((i) => i.id)).not.toContain(live);
  });

  it("filtra por data (horário de Brasília)", async () => {
    const r = await listFinishedMatches(
      db,
      parseFilters({ de: "2026-12-01", ate: "2026-12-01" }),
    );
    expect(r.items.map((i) => i.id)).toEqual([bo1]);
  });

  it("filtra por mapa", async () => {
    const [mm] = await db
      .select({ slug: schema.maps.slug })
      .from(schema.matchMaps)
      .innerJoin(schema.maps, eq(schema.maps.id, schema.matchMaps.mapId))
      .where(eq(schema.matchMaps.matchId, bo1));
    const r = await listFinishedMatches(db, parseFilters({ mapa: mm.slug }));
    expect(r.items.map((i) => i.id)).toContain(bo1);
    for (const it of r.items)
      expect(it.maps.some((x) => x.slug === mm.slug)).toBe(true);
  });

  it("filtra por jogador e diz o time dele", async () => {
    const r = await listFinishedMatches(db, parseFilters({ jogador: ids[0] }));
    expect(r.items).toHaveLength(2);
    expect(r.items[0].playerTeam).toMatch(/^[AB]$/);
    const none = await listFinishedMatches(db, parseFilters({ jogador: ids[10] }));
    expect(none.items).toHaveLength(0);
  });

  it("opções de filtro vêm só de partidas encerradas", async () => {
    const o = await historyFilterOptions(db);
    expect(o.players).toHaveLength(10);
    expect(o.maps.length).toBeGreaterThanOrEqual(1);
  });

  it("detalhe: mapas, times, notas e stats", async () => {
    const d = (await matchDetail(db, bo3))!;
    expect(d.finished).toBe(true);
    expect(d.maps.map((m) => m.order)).toEqual([1, 2, 3]);
    expect(d.players).toHaveLength(10);
    expect(d.veto).toEqual([]); // sorteio, não veto
    const all = scoreboard(d.players, d.stats, null);
    const me = all.find((l) => l.playerId === ids[0])!;
    expect(me).toMatchObject({ kills: 20, deaths: 10, diff: 10, adr: 100, hsPct: 50, mvps: 3 });
    expect(me.ratingDelta).not.toBeNull();
    const map2 = scoreboard(d.players, d.stats, 2);
    expect(map2.find((l) => l.playerId === ids[0])!.kills).toBeNull();
    expect(await matchDetail(db, "00000000-0000-0000-0000-000000000000")).toBeNull();
  });
});
