/** Estatísticas e perfil público dos jogadores, lidos do banco. */
import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { RP_BASE } from "./balance";
import { rpAsRating, rpLedger } from "./rp";
import type { Role } from "./permissions";
import type { PlayerRoles } from "./cs-roles";
import { finalRating } from "./commitment";
import { commitmentOfOne, type Commitment } from "./commitment-db";
import type { AnyDb } from "./lobby-db";
import {
  matchMvp,
  matchSituation,
  officialMatch,
  scoreboard,
  type MapScore,
  type MatchPlayerInfo,
  type MatchSituation,
  type StatRow,
} from "./history";
import { currentStreak, sumStats, type LeaderInput, type MapStatRow, type StatTotals } from "./stats";

export type ProfileMatch = {
  matchId: string;
  lobbyId: string;
  /** Número da partida no servidor (MatchZy); chave das demos. */
  serverMatchId: number;
  finishedAt: Date | null;
  format: "bo1" | "bo3";
  team: "A" | "B";
  won: boolean;
  maps: { name: string; scoreMine: number | null; scoreTheirs: number | null }[];
  /** null quando a partida não teve stats do servidor (placar lançado à mão). */
  stats: StatTotals | null;
  ratingBefore: number;
  ratingAfter: number | null;
};

export type PlayerProfile = {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  role: Role;
  isTest: boolean;
  /** SteamID64 público informado pelo jogador (opcional). */
  steamId64: string | null;
  /** Funções preferidas declaradas pelo jogador. */
  roles: PlayerRoles;
  memberSince: Date;
  /** Rating mostrado: skill menos o desconto do Nível de Comprometimento. */
  rating: number;
  /** Rating só de skill (OpenSkill μ − 3σ), o que o balanceamento usa. */
  skillRating: number;
  /** Nível de Comprometimento (0 a 100) e faltas que contam. */
  commitment: Commitment;
  played: number;
  wins: number;
  streak: number;
  /** Partidas que tiveram stats do servidor. */
  statMatches: number;
  totals: StatTotals;
  /** Nota depois de cada partida, da mais velha para a mais nova (primeiro ponto = antes da 1ª). */
  ratingSeries: { at: Date | null; rating: number }[];
  /** Mais novas primeiro. */
  matches: ProfileMatch[];
};

export async function playerProfile(db: AnyDb, playerId: string): Promise<PlayerProfile | null> {
  const p = schema.players;
  const [player] = await db.select().from(p).where(eq(p.id, playerId)).limit(1);
  if (!player || player.status === "deleted") return null;

  const mp = schema.matchPlayers;
  const m = schema.matches;
  const played = await db
    .select({
      matchId: m.id,
      lobbyId: m.lobbyId,
      serverMatchId: m.serverMatchId,
      finishedAt: m.finishedAt,
      format: m.format,
      winner: m.winner,
      team: mp.team,
      muBefore: mp.muBefore,
      sigmaBefore: mp.sigmaBefore,
      muAfter: mp.muAfter,
      sigmaAfter: mp.sigmaAfter,
    })
    .from(mp)
    .innerJoin(m, eq(m.id, mp.matchId))
    .where(and(eq(mp.playerId, playerId), isNotNull(m.winner), eq(m.practice, false)))
    .orderBy(desc(m.finishedAt), desc(m.createdAt));

  const ids = played.map((r) => r.matchId);
  const ledger = await rpLedger(db);
  const rpOf = (matchId: string) => ledger.byMatch.get(matchId)?.get(playerId) ?? null;
  const mapRows = ids.length
    ? await db
        .select({
          matchId: schema.matchMaps.matchId,
          order: schema.matchMaps.order,
          name: schema.maps.name,
          scoreA: schema.matchMaps.scoreA,
          scoreB: schema.matchMaps.scoreB,
        })
        .from(schema.matchMaps)
        .innerJoin(schema.maps, eq(schema.maps.id, schema.matchMaps.mapId))
        .where(inArray(schema.matchMaps.matchId, ids))
        .orderBy(asc(schema.matchMaps.order))
    : [];
  const s = schema.matchPlayerMapStats;
  const statRows = ids.length
    ? await db
        .select()
        .from(s)
        .where(and(eq(s.playerId, playerId), inArray(s.matchId, ids)))
    : [];

  const matches: ProfileMatch[] = played.map((r) => {
    const mine = statRows.filter((x) => x.matchId === r.matchId);
    return {
      matchId: r.matchId,
      lobbyId: r.lobbyId,
      serverMatchId: r.serverMatchId,
      finishedAt: r.finishedAt,
      format: r.format,
      team: r.team,
      won: r.team === r.winner,
      maps: mapRows
        .filter((x) => x.matchId === r.matchId && (x.scoreA !== null || x.scoreB !== null))
        .map((x) => ({
          name: x.name,
          scoreMine: r.team === "A" ? x.scoreA : x.scoreB,
          scoreTheirs: r.team === "A" ? x.scoreB : x.scoreA,
        })),
      stats: mine.length ? sumStats(mine) : null,
      // RP fixo por partida (rp.ts), em unidades de rating para o toRp das telas.
      ratingBefore: rpAsRating(rpOf(r.matchId)?.before ?? RP_BASE),
      ratingAfter: rpOf(r.matchId) ? rpAsRating(rpOf(r.matchId)!.after) : null,
    };
  });

  const commitment = await commitmentOfOne(db, player.id);
  const oldestFirst = [...matches].reverse();
  const ratingSeries = oldestFirst.length
    ? [
        { at: null, rating: oldestFirst[0].ratingBefore },
        ...oldestFirst
          .filter((x) => x.ratingAfter !== null)
          .map((x) => ({ at: x.finishedAt, rating: x.ratingAfter! })),
      ]
    : [];

  return {
    id: player.id,
    nickname: player.nickname,
    avatarUrl: player.avatarUrl,
    role: player.role,
    isTest: player.isTest,
    steamId64: player.steamId64,
    roles: { main: player.csRoleMain, alt: player.csRoleAlt },
    memberSince: player.createdAt,
    rating: finalRating(rpAsRating(ledger.total.get(player.id) ?? RP_BASE), commitment.score),
    skillRating: rpAsRating(ledger.total.get(player.id) ?? RP_BASE),
    commitment,
    played: matches.length,
    wins: matches.filter((x) => x.won).length,
    streak: currentStreak(matches.map((x) => x.won)),
    statMatches: matches.filter((x) => x.stats).length,
    totals: sumStats(statRows as MapStatRow[]),
    ratingSeries,
    matches,
  };
}

/**
 * Totais de stats de todos os jogadores reais e ativos, só de partidas
 * encerradas. Base dos destaques e das colunas K/D e ADR do ranking.
 */
export async function statsByPlayer(db: AnyDb): Promise<Map<string, LeaderInput>> {
  const p = schema.players;
  const s = schema.matchPlayerMapStats;
  const m = schema.matches;
  const rows = await db
    .select({
      id: p.id,
      nickname: p.nickname,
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
    .innerJoin(p, eq(p.id, s.playerId))
    .innerJoin(m, eq(m.id, s.matchId))
    .where(and(eq(p.status, "active"), eq(p.isTest, false), isNotNull(m.winner), eq(m.practice, false)))
    .groupBy(p.id);
  return new Map(
    rows.map((r) => [
      r.id,
      {
        id: r.id,
        nickname: r.nickname,
        statMatches: Number(r.statMatches),
        wins: 0,
        totals: sumStats([
          {
            kills: Number(r.kills),
            deaths: Number(r.deaths),
            assists: Number(r.assists),
            damage: Number(r.damage),
            headshotKills: Number(r.headshotKills),
            roundsPlayed: Number(r.roundsPlayed),
            mvps: Number(r.mvps),
          },
        ]),
      },
    ]),
  );
}

/** Partidas da média do Rating (as últimas válidas) e da forma recente. */
export const RATING_WINDOW = 20;
export const RATING_FORM_WINDOW = 5;
/** Partidas válidas para entrar no ranking e no card de Rating. */
/** Partidas sem multi-kills (13 e 14/12) entram na média com os multi-kills estimados. */
export const COUNT_ESTIMATED_MULTIKILLS = true;
export const RATING_MIN_MATCHES = 5;

/**
 * Rating médio ponderado pelos rounds do próprio jogador, nas últimas
 * RATING_WINDOW partidas válidas (situação completa, metade dos rounds ou
 * mais, com vencedor, sem treino). Forma recente: a mesma conta nas últimas
 * RATING_FORM_WINDOW. Elegível com RATING_MIN_MATCHES válidas ou mais.
 */
export type RatingSummary = {
  avg: number;
  /** Partidas na média (até RATING_WINDOW). */
  matches: number;
  /** Total de partidas válidas (pode passar de RATING_WINDOW). */
  valid: number;
  eligible: boolean;
  form: number;
  formMatches: number;
};

/** Quando a partida aconteceu, para ordenar a janela da média. */
export type MatchWhen = { finishedAt: number | null; createdAt: number; matchId: string };

/**
 * Ordem cronológica determinística, da mais nova para a mais velha:
 * finished_at DESC, depois created_at DESC, depois o id (desempate final,
 * para nunca depender da ordem do banco). Partida sem finished_at (não
 * deveria existir com vencedor, mas é tratada) vai para o fim, como a
 * mais antiga, ordenada entre si por created_at e id.
 */
export function newestFirst(a: MatchWhen, b: MatchWhen): number {
  if (a.finishedAt !== b.finishedAt) {
    if (a.finishedAt === null) return 1;
    if (b.finishedAt === null) return -1;
    return b.finishedAt - a.finishedAt;
  }
  if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
  return a.matchId < b.matchId ? 1 : a.matchId > b.matchId ? -1 : 0;
}

/** Média ponderada por rounds, com 2 casas. */
export function weightedRating(entries: { rating: number; rounds: number }[]): number | null {
  const rounds = entries.reduce((a, e) => a + e.rounds, 0);
  if (!rounds) return null;
  return Math.round((entries.reduce((a, e) => a + e.rating * e.rounds, 0) / rounds) * 100) / 100;
}

/** Resume as partidas válidas de um jogador (mais novas primeiro). */
export function summarizeRating(
  newestFirst: { rating: number; rounds: number }[],
): RatingSummary | null {
  const last = newestFirst.slice(0, RATING_WINDOW);
  const avg = weightedRating(last);
  if (avg === null) return null;
  const formEntries = newestFirst.slice(0, RATING_FORM_WINDOW);
  return {
    avg,
    matches: last.length,
    valid: newestFirst.length,
    eligible: newestFirst.length >= RATING_MIN_MATCHES,
    form: weightedRating(formEntries)!,
    formMatches: formEntries.length,
  };
}

export type MatchAwards = {
  /** Vezes que cada jogador foi o MVP oficial da partida (situação completa, Rating no RP). */
  mvps: Map<string, number>;
  /** MVPs estimados (sem multi-kills, incompleta, antecipada): fora da contagem oficial. */
  mvpsEstimated: Map<string, number>;
  /** Rating médio e forma recente de cada jogador (ver RatingSummary). */
  rating: Map<string, RatingSummary>;
  /** Rating de cada jogador em cada partida: matchId -> playerId -> Rating. */
  perMatch: Map<string, Map<string, number>>;
  /** Situação dos dados de cada partida (nula sem stats). */
  situation: Map<string, MatchSituation | null>;
};

/**
 * MVP e Rating (playerRating) de cada partida, pelo mesmo
 * placar da página da partida. Só partidas valendo, encerradas e com stats.
 */
export async function matchAwards(db: AnyDb, opts: { playerId?: string } = {}): Promise<MatchAwards> {
  const mp = schema.matchPlayers;
  const m = schema.matches;
  const p = schema.players;
  const s = schema.matchPlayerMapStats;
  // Com playerId, só as partidas dessa pessoa (perfil); sem, todas (ranking).
  const valid = and(
    isNotNull(m.winner),
    eq(m.practice, false),
    opts.playerId
      ? inArray(m.id, db.select({ id: mp.matchId }).from(mp).where(eq(mp.playerId, opts.playerId)))
      : undefined,
  );
  const mm = schema.matchMaps;
  const [players, stats, maps] = await Promise.all([
    db
      .select({
        matchId: mp.matchId,
        playerId: mp.playerId,
        nickname: p.nickname,
        team: mp.team,
        muBefore: mp.muBefore,
        sigmaBefore: mp.sigmaBefore,
        muAfter: mp.muAfter,
        sigmaAfter: mp.sigmaAfter,
        perfFactor: mp.perfFactor,
        finishedAt: m.finishedAt,
        createdAt: m.createdAt,
      })
      .from(mp)
      .innerJoin(m, eq(m.id, mp.matchId))
      .innerJoin(p, eq(p.id, mp.playerId))
      .where(valid),
    db
      .select({
        matchId: s.matchId,
        playerId: s.playerId,
        mapOrder: s.mapOrder,
        kills: s.kills,
        deaths: s.deaths,
        assists: s.assists,
        damage: s.damage,
        headshotKills: s.headshotKills,
        roundsPlayed: s.roundsPlayed,
        mvps: s.mvps,
        k1: s.k1,
        k2: s.k2,
        k3: s.k3,
        k4: s.k4,
        aces: s.aces,
        firstKills: s.firstKills,
        firstDeaths: s.firstDeaths,
        kastRounds: s.kastRounds,
        clutchesWon: s.clutchesWon,
        utilityDamage: s.utilityDamage,
      })
      .from(s)
      .innerJoin(m, eq(m.id, s.matchId))
      .where(valid),
    db
      .select({ matchId: mm.matchId, order: mm.order, scoreA: mm.scoreA, scoreB: mm.scoreB })
      .from(mm)
      .innerJoin(m, eq(m.id, mm.matchId))
      .where(valid),
  ]);
  const byMatch = new Map<
    string,
    { players: MatchPlayerInfo[]; stats: StatRow[]; maps: MapScore[]; when: MatchWhen }
  >();
  const slot = (id: string) => {
    let x = byMatch.get(id);
    if (!x)
      byMatch.set(id, (x = { players: [], stats: [], maps: [], when: { finishedAt: null, createdAt: 0, matchId: id } }));
    return x;
  };
  for (const { matchId, finishedAt, createdAt, ...pl } of players) {
    const x = slot(matchId);
    x.players.push(pl as MatchPlayerInfo);
    x.when = {
      finishedAt: finishedAt ? new Date(finishedAt).getTime() : null,
      createdAt: new Date(createdAt).getTime(),
      matchId,
    };
  }
  for (const { matchId, ...st } of stats) slot(matchId).stats.push(st as StatRow);
  for (const { matchId, ...mp } of maps) slot(matchId).maps.push(mp);
  const mvps = new Map<string, number>();
  const mvpsEstimated = new Map<string, number>();
  const situation = new Map<string, MatchSituation | null>();
  const validByPlayer = new Map<string, (MatchWhen & { rating: number; rounds: number })[]>();
  const perMatch = new Map<string, Map<string, number>>();
  for (const [matchId, x] of byMatch) {
    if (!x.stats.length || !x.players.length) continue;
    const lines = scoreboard(x.players, x.stats, null, x.maps);
    // MVP oficial só de partida completa em que o Rating entrou no RP.
    // Sem multi-kills, rendição, W.O. ou stats faltando: MVP estimado.
    const sit = matchSituation(x.maps, x.stats);
    situation.set(matchId, sit);
    const mvp = matchMvp(lines);
    const count = officialMatch(sit, x.players) ? mvps : mvpsEstimated;
    if (mvp) count.set(mvp.playerId, (count.get(mvp.playerId) ?? 0) + 1);
    const ratings = new Map<string, number>();
    for (const l of lines) {
      if (l.impact === null) continue;
      ratings.set(l.playerId, l.impact);
      // Entra na média a partida completa (ou a sem multi-kills, com eles
      // estimados), com metade dos rounds ou mais.
      if ((sit !== "completa" && !(COUNT_ESTIMATED_MULTIKILLS && sit === "sem-multikills")) || l.fewRounds || !l.rounds) continue;
      const list = validByPlayer.get(l.playerId) ?? [];
      list.push({ ...x.when, rating: l.impact, rounds: l.rounds });
      validByPlayer.set(l.playerId, list);
    }
    perMatch.set(matchId, ratings);
  }
  const rating = new Map<string, RatingSummary>();
  for (const [id, list] of validByPlayer) {
    const sum = summarizeRating([...list].sort(newestFirst));
    if (sum) rating.set(id, sum);
  }
  return { mvps, mvpsEstimated, rating, perMatch, situation };
}

/** Quantas vezes cada jogador foi o MVP da partida (maior Rating). */
export async function matchMvpCounts(db: AnyDb): Promise<Map<string, number>> {
  return (await matchAwards(db)).mvps;
}
