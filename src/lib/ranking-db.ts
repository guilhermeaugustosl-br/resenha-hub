/**
 * Ranking: jogadores reais e ativos com pelo menos uma partida encerrada.
 * Ordem pelo Rating final, que já desconta o Nível de Comprometimento.
 */
import { and, eq, isNotNull, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { displayRating } from "./balance";
import { COMMITMENT, finalRating } from "./commitment";
import { commitmentOf } from "./commitment-db";
import type { AnyDb } from "./lobby-db";

export type RankRow = {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  /** Rating final (skill − desconto do comprometimento). */
  rating: number;
  /** Nível de Comprometimento (0 a 100). */
  commitment: number;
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
      avatarUrl: p.avatarUrl,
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
  const commitment = await commitmentOf(db, rows.map((r) => r.id));
  return rows
    .map((r) => ({
      id: r.id,
      nickname: r.nickname,
      avatarUrl: r.avatarUrl,
      rating: finalRating(displayRating(r.mu, r.sigma), commitment.get(r.id)?.score ?? COMMITMENT.max),
      commitment: commitment.get(r.id)?.score ?? COMMITMENT.max,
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
