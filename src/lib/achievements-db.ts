/** Busca o histórico do jogador e calcula as conquistas. */
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import {
  computeAchievements,
  type Achievement,
  type PlayerMatch,
} from "./achievements";
import type { AnyDb } from "./lobby-db";

export async function playerAchievements(
  db: AnyDb,
  playerId: string,
): Promise<Achievement[]> {
  const m = schema.matches;
  const mp = schema.matchPlayers;
  const mine = await db
    .select({
      matchId: m.id,
      finishedAt: m.finishedAt,
      winner: m.winner,
      predictedWinA: m.predictedWinA,
      captainA: m.captainA,
      captainB: m.captainB,
      team: mp.team,
    })
    .from(mp)
    .innerJoin(m, eq(m.id, mp.matchId))
    .where(
      and(eq(mp.playerId, playerId), isNotNull(m.winner), eq(m.practice, false), isNotNull(m.finishedAt)),
    );
  const ids = mine.map((r) => r.matchId);

  const maps = ids.length
    ? await db
        .select({
          matchId: schema.matchMaps.matchId,
          scoreA: schema.matchMaps.scoreA,
          scoreB: schema.matchMaps.scoreB,
        })
        .from(schema.matchMaps)
        .where(inArray(schema.matchMaps.matchId, ids))
    : [];

  const s = schema.matchPlayerMapStats;
  const stats = ids.length
    ? await db
        .select({
          matchId: s.matchId,
          playerId: s.playerId,
          kills: sql<number>`sum(${s.kills})::int`,
          damage: sql<number>`sum(${s.damage})::int`,
          aces: sql<number>`sum(${s.aces})::int`,
          mvps: sql<number>`sum(${s.mvps})::int`,
        })
        .from(s)
        .where(inArray(s.matchId, ids))
        .groupBy(s.matchId, s.playerId)
    : [];
  const statsByMatch = new Map<string, typeof stats>();
  for (const r of stats)
    statsByMatch.set(r.matchId, [...(statsByMatch.get(r.matchId) ?? []), r]);

  const history: PlayerMatch[] = mine.map((r) => {
    const all = statsByMatch.get(r.matchId) ?? [];
    const own = all.find((x) => x.playerId === playerId);
    const top = [...all].sort(
      (a, b) => Number(b.kills) - Number(a.kills) || Number(b.damage) - Number(a.damage),
    )[0];
    return {
      matchId: r.matchId,
      finishedAt: r.finishedAt!,
      team: r.team,
      winner: r.winner!,
      predictedWinA: r.predictedWinA,
      wasCaptain: r.captainA === playerId || r.captainB === playerId,
      maps: maps
        .filter((x) => x.matchId === r.matchId && x.scoreA !== null && x.scoreB !== null)
        .map((x) =>
          r.team === "A"
            ? { own: x.scoreA!, opp: x.scoreB! }
            : { own: x.scoreB!, opp: x.scoreA! },
        ),
      stats: own
        ? { kills: Number(own.kills), aces: Number(own.aces), mvps: Number(own.mvps) }
        : null,
      topFragger: !!own && top?.playerId === playerId && Number(own.kills) > 0,
    };
  });

  const st = schema.seasonStandings;
  const seasons = await db
    .select({
      seasonName: schema.seasons.name,
      endedAt: schema.seasons.endsAt,
      position: st.position,
    })
    .from(st)
    .innerJoin(schema.seasons, eq(schema.seasons.id, st.seasonId))
    .where(
      and(eq(st.playerId, playerId), isNotNull(st.position), isNotNull(schema.seasons.endsAt)),
    );

  return computeAchievements(
    history,
    seasons.map((x) => ({
      seasonName: x.seasonName,
      endedAt: x.endedAt!,
      position: x.position!,
    })),
  );
}
