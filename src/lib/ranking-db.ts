/** Ranking: jogadores reais e ativos com pelo menos uma partida encerrada. */
import { and, eq, isNotNull, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { displayRating } from "./balance";
import type { AnyDb } from "./lobby-db";

export type RankRow = {
  id: string;
  nickname: string;
  rating: number;
  played: number;
  wins: number;
};

export async function ranking(db: AnyDb): Promise<RankRow[]> {
  const p = schema.players;
  const mp = schema.matchPlayers;
  const m = schema.matches;
  const rows = await db
    .select({
      id: p.id,
      nickname: p.nickname,
      mu: p.ratingMu,
      sigma: p.ratingSigma,
      played: sql<number>`count(*)::int`,
      wins: sql<number>`count(*) filter (where ${mp.team} = ${m.winner})::int`,
    })
    .from(p)
    .innerJoin(mp, eq(mp.playerId, p.id))
    .innerJoin(m, eq(m.id, mp.matchId))
    .where(
      and(eq(p.status, "active"), eq(p.isTest, false), isNotNull(m.winner), eq(m.practice, false)),
    )
    .groupBy(p.id);
  return rows
    .map((r) => ({
      id: r.id,
      nickname: r.nickname,
      rating: displayRating(r.mu, r.sigma),
      played: Number(r.played),
      wins: Number(r.wins),
    }))
    .sort(
      (a, b) =>
        b.rating - a.rating ||
        b.wins - a.wins ||
        a.nickname.localeCompare(b.nickname),
    );
}
