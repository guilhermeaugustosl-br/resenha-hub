/** Patente de cada jogador a partir do banco (Rating final, já com o comprometimento, + partidas jogadas). */
import { and, eq, isNotNull, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { displayRating } from "./balance";
import { COMMITMENT, ratingPenalty } from "./commitment";
import { commitmentOf } from "./commitment-db";
import type { AnyDb } from "./lobby-db";
import { DEFAULT_RATING } from "./levels";
import { patente, type Patente } from "./patentes";

export type PatenteRow = {
  id: string;
  nickname: string;
  jogadas: number;
  posicao: number;
  patente: Patente;
};

/**
 * Todos os jogadores reais e ativos com partida encerrada, em ordem de nota.
 * A posição segue o mesmo critério do /ranking.
 */
export async function patentes(db: AnyDb): Promise<PatenteRow[]> {
  const p = schema.players;
  const mp = schema.matchPlayers;
  const m = schema.matches;
  const rows = await db
    .select({
      id: p.id,
      nickname: p.nickname,
      mu: p.ratingMu,
      sigma: p.ratingSigma,
      jogadas: sql<number>`count(*)::int`,
      wins: sql<number>`count(*) filter (where ${mp.team} = ${m.winner})::int`,
    })
    .from(p)
    .innerJoin(mp, eq(mp.playerId, p.id))
    .innerJoin(m, eq(m.id, mp.matchId))
    .where(and(eq(p.status, "active"), eq(p.isTest, false), isNotNull(m.winner), eq(m.practice, false)))
    .groupBy(p.id);
  const commitment = await commitmentOf(db, rows.map((r) => r.id));
  return rows
    .map((r) => {
      const desconto = ratingPenalty(commitment.get(r.id)?.score ?? COMMITMENT.max);
      return { ...r, jogadas: Number(r.jogadas), wins: Number(r.wins), desconto, nota: displayRating(r.mu, r.sigma) - desconto };
    })
    .sort((a, b) => b.nota - a.nota || b.wins - a.wins || a.nickname.localeCompare(b.nickname))
    .map((r, i) => ({
      id: r.id,
      nickname: r.nickname,
      jogadas: r.jogadas,
      posicao: i + 1,
      patente: patente({ mu: r.mu, sigma: r.sigma, jogadas: r.jogadas, desconto: r.desconto }, i + 1),
    }));
}

/** Patente de um jogador (calibrando com 0 partidas se nunca jogou). */
export async function patenteDe(db: AnyDb, playerId: string): Promise<Patente> {
  const row = (await patentes(db)).find((r) => r.id === playerId);
  return row?.patente ?? patente({ ...DEFAULT_RATING, jogadas: 0 });
}
