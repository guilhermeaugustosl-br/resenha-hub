/** Histórico de partidas no banco: lista com filtros e detalhe de uma partida. */
import { and, asc, desc, eq, exists, gte, inArray, isNotNull, lt, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import { dayRange, PAGE_SIZE, type HistoryFilters, type MatchPlayerInfo, type StatRow } from "./history";
import type { AnyDb } from "./lobby-db";
import type { Format, Kind, Side, Team } from "./veto";

export type HistoryMap = {
  order: number;
  name: string;
  slug: string;
  scoreA: number | null;
  scoreB: number | null;
};

export type HistoryItem = {
  id: string;
  format: Format;
  winner: Team;
  finishedAt: Date;
  /** Partida de treino (não conta para nota, ranking nem temporada). */
  practice: boolean;
  teamName: Record<Team, string>;
  maps: HistoryMap[];
  /** Time do jogador de referência (o filtrado ou quem está vendo), para vitória/derrota. */
  playerTeam: Team | null;
};

/**
 * Partidas encerradas, mais recentes primeiro. `hasMore` indica se existe próxima página.
 * `pov`: jogador cujo resultado aparece em cada cartão (padrão: o do filtro).
 * `extra`: condição a mais e tamanho da página (busca rápida, search-db.ts).
 */
export async function listFinishedMatches(
  db: AnyDb,
  f: HistoryFilters,
  pov: string | undefined = f.player,
  { where, limit = PAGE_SIZE }: { where?: SQL; limit?: number } = {},
): Promise<{ items: HistoryItem[]; hasMore: boolean }> {
  const m = schema.matches;
  const mm = schema.matchMaps;
  const mp = schema.matchPlayers;
  const capA = alias(schema.players, "cap_a");
  const capB = alias(schema.players, "cap_b");
  const { from, until } = dayRange(f);

  const conds = [isNotNull(m.winner), isNotNull(m.finishedAt), where];
  if (from) conds.push(gte(m.finishedAt, from));
  if (until) conds.push(lt(m.finishedAt, until));
  if (f.kind) conds.push(eq(m.practice, f.kind === "treino"));
  if (f.map)
    conds.push(
      exists(
        db
          .select({ x: sql`1` })
          .from(mm)
          .innerJoin(schema.maps, eq(schema.maps.id, mm.mapId))
          .where(and(eq(mm.matchId, m.id), eq(schema.maps.slug, f.map))),
      ),
    );
  if (f.player)
    conds.push(
      exists(
        db
          .select({ x: sql`1` })
          .from(mp)
          .where(and(eq(mp.matchId, m.id), eq(mp.playerId, f.player))),
      ),
    );

  const rows = await db
    .select({
      id: m.id,
      format: m.format,
      winner: m.winner,
      finishedAt: m.finishedAt,
      practice: m.practice,
      capA: capA.nickname,
      capB: capB.nickname,
    })
    .from(m)
    .leftJoin(capA, eq(capA.id, m.captainA))
    .leftJoin(capB, eq(capB.id, m.captainB))
    .where(and(...conds))
    .orderBy(desc(m.finishedAt), desc(m.id))
    .limit(limit + 1)
    .offset((f.page - 1) * limit);

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const ids = page.map((r) => r.id);

  const maps = ids.length
    ? await db
        .select({
          matchId: mm.matchId,
          order: mm.order,
          name: schema.maps.name,
          slug: schema.maps.slug,
          scoreA: mm.scoreA,
          scoreB: mm.scoreB,
        })
        .from(mm)
        .innerJoin(schema.maps, eq(schema.maps.id, mm.mapId))
        .where(inArray(mm.matchId, ids))
        .orderBy(asc(mm.order))
    : [];
  const mine =
    ids.length && pov
      ? await db
          .select({ matchId: mp.matchId, team: mp.team })
          .from(mp)
          .where(and(inArray(mp.matchId, ids), eq(mp.playerId, pov)))
      : [];

  return {
    hasMore,
    items: page.map((r) => ({
      id: r.id,
      format: r.format,
      winner: r.winner!,
      finishedAt: r.finishedAt!,
      practice: r.practice,
      teamName: { A: r.capA ?? "A", B: r.capB ?? "B" },
      maps: maps
        .filter((x) => x.matchId === r.id)
        .map((x) => ({
          order: x.order,
          name: x.name,
          slug: x.slug,
          scoreA: x.scoreA,
          scoreB: x.scoreB,
        })),
      playerTeam: mine.find((x) => x.matchId === r.id)?.team ?? null,
    })),
  };
}

/** Opções dos filtros: mapas e jogadores que já aparecem em alguma partida encerrada. */
export async function historyFilterOptions(db: AnyDb) {
  const m = schema.matches;
  const [maps, players] = await Promise.all([
    db
      .selectDistinct({ slug: schema.maps.slug, name: schema.maps.name })
      .from(schema.matchMaps)
      .innerJoin(schema.maps, eq(schema.maps.id, schema.matchMaps.mapId))
      .innerJoin(m, eq(m.id, schema.matchMaps.matchId))
      .where(isNotNull(m.winner))
      .orderBy(asc(schema.maps.name)),
    db
      .selectDistinct({ id: schema.players.id, nickname: schema.players.nickname })
      .from(schema.matchPlayers)
      .innerJoin(schema.players, eq(schema.players.id, schema.matchPlayers.playerId))
      .innerJoin(m, eq(m.id, schema.matchPlayers.matchId))
      .where(isNotNull(m.winner))
      .orderBy(asc(schema.players.nickname)),
  ]);
  return { maps, players };
}

export type VetoLine = {
  step: number;
  team: Team;
  kind: Kind;
  mapName: string;
  side: Side | null;
};

export type MatchDetail = {
  id: string;
  lobbyId: string;
  serverMatchId: number;
  format: Format;
  winner: Team | null;
  finished: boolean;
  /** Encerrada e anulada pelo admin: não vale para nada. */
  voided: boolean;
  /** Partida de treino (não conta para nota, ranking nem temporada). */
  practice: boolean;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
  predictedWinA: number | null;
  serverName: string | null;
  organizer: string | null;
  captain: Record<Team, string | null>;
  maps: (HistoryMap & { pickedBy: Team | null; teamAStartSide: Side | null })[];
  veto: VetoLine[];
  players: MatchPlayerInfo[];
  stats: StatRow[];
  /** Acompanhamento ao vivo (página da partida antes do resultado). */
  lobbyStatus: string;
  organizerId: string | null;
  serverId: string | null;
  releasedAt: Date | null;
  serverLoadedAt: Date | null;
  teamMode: string;
  captainId: Record<Team, string | null>;
  live: { map: number | null; round: number | null; a: number | null; b: number | null };
  serverState: unknown;
  tsState: unknown;
  serverEventAt: Date | null;
};

/** Tudo o que a página da partida mostra. Nulo se a partida não existe. */
export async function matchDetail(
  db: AnyDb,
  matchId: string,
): Promise<MatchDetail | null> {
  const m = schema.matches;
  const [row] = await db
    .select({
      match: m,
      status: schema.lobbies.status,
      serverId: schema.lobbies.serverId,
      organizerId: schema.lobbies.createdBy,
      serverName: schema.gameServers.name,
      organizer: schema.players.nickname,
    })
    .from(m)
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, m.lobbyId))
    .leftJoin(schema.gameServers, eq(schema.gameServers.id, schema.lobbies.serverId))
    .leftJoin(schema.players, eq(schema.players.id, schema.lobbies.createdBy))
    .where(eq(m.id, matchId))
    .limit(1);
  if (!row) return null;
  const x = row.match;

  const [players, maps, veto, stats] = await Promise.all([
    db
      .select({
        playerId: schema.matchPlayers.playerId,
        nickname: schema.players.nickname,
        team: schema.matchPlayers.team,
        muBefore: schema.matchPlayers.muBefore,
        sigmaBefore: schema.matchPlayers.sigmaBefore,
        muAfter: schema.matchPlayers.muAfter,
        sigmaAfter: schema.matchPlayers.sigmaAfter,
        avatarUrl: schema.players.avatarUrl,
        perfFactor: schema.matchPlayers.perfFactor,
      })
      .from(schema.matchPlayers)
      .innerJoin(schema.players, eq(schema.players.id, schema.matchPlayers.playerId))
      .where(eq(schema.matchPlayers.matchId, matchId)),
    db
      .select({
        order: schema.matchMaps.order,
        name: schema.maps.name,
        slug: schema.maps.slug,
        scoreA: schema.matchMaps.scoreA,
        scoreB: schema.matchMaps.scoreB,
        pickedBy: schema.matchMaps.pickedBy,
        teamAStartSide: schema.matchMaps.teamAStartSide,
      })
      .from(schema.matchMaps)
      .innerJoin(schema.maps, eq(schema.maps.id, schema.matchMaps.mapId))
      .where(eq(schema.matchMaps.matchId, matchId))
      .orderBy(asc(schema.matchMaps.order)),
    db
      .select({
        step: schema.vetoActions.step,
        team: schema.vetoActions.team,
        kind: schema.vetoActions.kind,
        mapName: schema.maps.name,
        side: schema.vetoActions.side,
      })
      .from(schema.vetoActions)
      .innerJoin(schema.maps, eq(schema.maps.id, schema.vetoActions.mapId))
      .where(eq(schema.vetoActions.matchId, matchId))
      .orderBy(asc(schema.vetoActions.step)),
    db
      .select({
        playerId: schema.matchPlayerMapStats.playerId,
        mapOrder: schema.matchPlayerMapStats.mapOrder,
        kills: schema.matchPlayerMapStats.kills,
        deaths: schema.matchPlayerMapStats.deaths,
        assists: schema.matchPlayerMapStats.assists,
        damage: schema.matchPlayerMapStats.damage,
        headshotKills: schema.matchPlayerMapStats.headshotKills,
        roundsPlayed: schema.matchPlayerMapStats.roundsPlayed,
        mvps: schema.matchPlayerMapStats.mvps,
        k1: schema.matchPlayerMapStats.k1,
        k2: schema.matchPlayerMapStats.k2,
        k3: schema.matchPlayerMapStats.k3,
        k4: schema.matchPlayerMapStats.k4,
        aces: schema.matchPlayerMapStats.aces,
        firstKills: schema.matchPlayerMapStats.firstKills,
        firstDeaths: schema.matchPlayerMapStats.firstDeaths,
        kastRounds: schema.matchPlayerMapStats.kastRounds,
        clutchesWon: schema.matchPlayerMapStats.clutchesWon,
        utilityDamage: schema.matchPlayerMapStats.utilityDamage,
      })
      .from(schema.matchPlayerMapStats)
      .where(eq(schema.matchPlayerMapStats.matchId, matchId)),
  ]);

  const nick = (id: string | null) =>
    players.find((p) => p.playerId === id)?.nickname ?? null;
  return {
    id: x.id,
    lobbyId: x.lobbyId,
    serverMatchId: x.serverMatchId,
    format: x.format,
    winner: x.winner,
    finished: row.status === "finished" && !!x.winner,
    voided: row.status === "finished" && !x.winner && !!x.finishedAt,
    practice: x.practice,
    startedAt: x.startedAt,
    finishedAt: x.finishedAt,
    createdAt: x.createdAt,
    predictedWinA: x.predictedWinA,
    serverName: row.serverName,
    organizer: row.organizer,
    captain: { A: nick(x.captainA), B: nick(x.captainB) },
    maps,
    veto,
    players,
    stats,
    lobbyStatus: row.status,
    organizerId: row.organizerId,
    serverId: row.serverId,
    releasedAt: x.releasedAt,
    serverLoadedAt: x.serverLoadedAt,
    teamMode: x.teamMode,
    captainId: { A: x.captainA, B: x.captainB },
    live: { map: x.liveMap, round: x.liveRound, a: x.liveScoreA, b: x.liveScoreB },
    serverState: x.serverState,
    tsState: x.tsState,
    serverEventAt: x.serverEventAt,
  };
}
