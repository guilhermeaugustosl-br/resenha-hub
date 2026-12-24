/**
 * Dados do card de stats de VÁRIOS jogadores de uma vez (lobby, draft,
 * montar times). Um número fixo de consultas agrupadas, seja qual for o
 * número de jogadores, e nenhuma consulta ao passar o mouse: a página já
 * entrega tudo pronto.
 *
 * Mesmas regras do perfil (playerProfile): só partidas encerradas com
 * vencedor (anulada não conta) e fora de treino; stats do MatchZy só dessas
 * partidas; Rating final com o desconto do comprometimento; patente do
 * mesmo cálculo do /ranking.
 */
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { RP_BASE } from "./balance";
import { rpAsRating, rpLedger, type RpLedger } from "./rp";
import { COMMITMENT, finalRating } from "./commitment";
import { commitmentOf } from "./commitment-db";
import { DEFAULT_RATING } from "./levels";
import type { AnyDb } from "./lobby-db";
import { patente } from "./patentes";
import { patentes } from "./patentes-db";
import type { PlayerCardData } from "./player-card";
import { sumStats } from "./stats";

export async function playerCards(
  db: AnyDb,
  playerIds: string[],
  /** Quem já calculou o RP passa aqui, para a conta não ser feita duas vezes. */
  knownLedger?: RpLedger | Promise<RpLedger>,
): Promise<Map<string, PlayerCardData>> {
  const ids = [...new Set(playerIds)];
  if (!ids.length) return new Map();
  const p = schema.players;
  const mp = schema.matchPlayers;
  const m = schema.matches;
  const s = schema.matchPlayerMapStats;
  const valid = and(isNotNull(m.winner), eq(m.practice, false));

  const [people, results, stats, commitment, ranks, ledger] = await Promise.all([
    db
      .select({
        id: p.id,
        nickname: p.nickname,
        avatarUrl: p.avatarUrl,
        isTest: p.isTest,
        mu: p.ratingMu,
        sigma: p.ratingSigma,
        main: p.csRoleMain,
        alt: p.csRoleAlt,
      })
      .from(p)
      .where(inArray(p.id, ids)),
    db
      .select({
        id: mp.playerId,
        played: sql<number>`count(*)::int`,
        wins: sql<number>`count(*) filter (where ${mp.team} = ${m.winner})::int`,
      })
      .from(mp)
      .innerJoin(m, eq(m.id, mp.matchId))
      .where(and(inArray(mp.playerId, ids), valid))
      .groupBy(mp.playerId),
    db
      .select({
        id: s.playerId,
        statMatches: sql<number>`count(distinct ${s.matchId})::int`,
        kills: sql<number>`sum(${s.kills})::int`,
        deaths: sql<number>`sum(${s.deaths})::int`,
        assists: sql<number>`sum(${s.assists})::int`,
        damage: sql<number>`sum(${s.damage})::int`,
        headshotKills: sql<number>`sum(${s.headshotKills})::int`,
        roundsPlayed: sql<number>`sum(${s.roundsPlayed})::int`,
        mvps: sql<number>`sum(${s.mvps})::int`,
      })
      .from(s)
      .innerJoin(m, eq(m.id, s.matchId))
      // Só linhas de quem jogou a partida pelo time (match_players), como no perfil.
      .innerJoin(mp, and(eq(mp.matchId, s.matchId), eq(mp.playerId, s.playerId)))
      .where(and(inArray(s.playerId, ids), valid))
      .groupBy(s.playerId),
    commitmentOf(db, ids),
    patentes(db),
    knownLedger ?? rpLedger(db),
  ]);

  const res = new Map(results.map((r) => [r.id, r]));
  const st = new Map(stats.map((r) => [r.id, r]));
  const pat = new Map(ranks.map((r) => [r.id, r.patente]));

  return new Map(
    people.map((x) => {
      const r = res.get(x.id);
      const t = st.get(x.id);
      const played = Number(r?.played ?? 0);
      const card: PlayerCardData = {
        id: x.id,
        nickname: x.nickname,
        avatarUrl: x.avatarUrl,
        isTest: x.isTest,
        rating: finalRating(rpAsRating(ledger.total.get(x.id) ?? RP_BASE), commitment.get(x.id)?.score ?? COMMITMENT.max),
        // Mesmo critério do perfil (patenteDe): fora do ranking = calibrando.
        patente: x.isTest ? null : (pat.get(x.id) ?? patente({ ...DEFAULT_RATING, jogadas: 0 })),
        roles: { main: x.main, alt: x.alt },
        played,
        wins: Number(r?.wins ?? 0),
        statMatches: Number(t?.statMatches ?? 0),
        totals: sumStats(
          t
            ? [
                {
                  kills: Number(t.kills),
                  deaths: Number(t.deaths),
                  assists: Number(t.assists),
                  damage: Number(t.damage),
                  headshotKills: Number(t.headshotKills),
                  roundsPlayed: Number(t.roundsPlayed),
                  mvps: Number(t.mvps),
                },
              ]
            : [],
        ),
      };
      return [x.id, card];
    }),
  );
}
