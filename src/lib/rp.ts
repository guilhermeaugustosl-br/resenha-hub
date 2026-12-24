/**
 * RP fixo por partida (decisão do Gui, 22/12): vitória vale +30 e derrota −25,
 * ajustados pelo Rating da partida (vitória de +10 a +50, derrota de −35 a −15).
 * O RP de cada um é 1000 + a soma das partidas valendo, em ordem de
 * encerramento. Nada é gravado: a conta é refeita a partir do histórico.
 * O OpenSkill (μ/σ) continua por trás só para montar os times.
 */
import { and, asc, eq, isNotNull } from "drizzle-orm";
import * as schema from "@/db/schema";
import { RP_BASE } from "./balance";
import { rpDelta } from "./rp-fixo";
import type { AnyDb } from "./lobby-db";
import { matchAwards, type RatingSummary } from "./stats-db";

export { RP_FIXO, rpAsRating, rpDelta } from "./rp-fixo";

export type RpEntry = { before: number; after: number; delta: number };

export type RpLedger = {
  /** RP atual de cada jogador que já jogou (quem nunca jogou tem RP_BASE). */
  total: Map<string, number>;
  /** RP antes e depois de cada jogador em cada partida. */
  byMatch: Map<string, Map<string, RpEntry>>;
  /** Partidas de cada jogador, em ordem (para o gráfico do perfil). */
  series: Map<string, { matchId: string; rp: number }[]>;
  /** Rating médio de cada jogador (o mesmo do perfil e do ranking), que a conta do RP já calcula. */
  rating: Map<string, RatingSummary>;
};

/** Refaz o RP de todo mundo, partida por partida, a partir do histórico. */
export async function rpLedger(db: AnyDb): Promise<RpLedger> {
  const m = schema.matches;
  const mp = schema.matchPlayers;
  const [rows, awards] = await Promise.all([
    db
      .select({
        matchId: m.id,
        winner: m.winner,
        playerId: mp.playerId,
        team: mp.team,
        perfFactor: mp.perfFactor,
      })
      .from(mp)
      .innerJoin(m, eq(m.id, mp.matchId))
      .where(and(isNotNull(m.winner), eq(m.practice, false)))
      .orderBy(asc(m.finishedAt), asc(m.createdAt), asc(m.id), asc(mp.playerId)),
    matchAwards(db),
  ]);
  const total = new Map<string, number>();
  const byMatch = new Map<string, Map<string, RpEntry>>();
  const series = new Map<string, { matchId: string; rp: number }[]>();
  for (const r of rows) {
    // O Rating só ajusta o RP quando entrou no fim da partida (fator gravado).
    const rating = r.perfFactor === null ? null : (awards.perMatch.get(r.matchId)?.get(r.playerId) ?? null);
    const before = total.get(r.playerId) ?? RP_BASE;
    const delta = rpDelta(r.team === r.winner, rating);
    const after = before + delta;
    total.set(r.playerId, after);
    let x = byMatch.get(r.matchId);
    if (!x) byMatch.set(r.matchId, (x = new Map()));
    x.set(r.playerId, { before, after, delta });
    const s = series.get(r.playerId) ?? [];
    s.push({ matchId: r.matchId, rp: after });
    series.set(r.playerId, s);
  }
  return { total, byMatch, series, rating: awards.rating };
}
