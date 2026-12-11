/** MatchZy no banco: monta a config da partida e aplica os eventos do servidor. */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import type { AnyDb } from "./lobby-db";
import {
  aggregateStats,
  buildMatchConfig,
  teamFromMatchzy,
  type MatchzyEvent,
} from "./matchzy";
import { finishMatchTx } from "./result-db";
import type { Team } from "./veto";

export async function matchByServerId(db: AnyDb, serverMatchId: number) {
  const [row] = await db
    .select({ match: schema.matches, lobby: schema.lobbies })
    .from(schema.matches)
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
    .where(eq(schema.matches.serverMatchId, serverMatchId))
    .limit(1);
  return row ?? null;
}

/** Monta a config. Erro amigável se a partida não está em jogo ou falta SteamID de alguém. */
export async function configForMatch(
  db: AnyDb,
  serverMatchId: number,
  eventsUrl: string,
  token: string,
): Promise<
  | { ok: true; config: ReturnType<typeof buildMatchConfig> }
  | { ok: false; error: string; missing?: string[] }
> {
  const row = await matchByServerId(db, serverMatchId);
  if (!row || row.lobby.status !== "live")
    return { ok: false, error: "Partida não está em jogo." };
  const m = row.match;
  const roster = await db
    .select({
      id: schema.players.id,
      nickname: schema.players.nickname,
      steamId: schema.players.steamId64,
      team: schema.matchPlayers.team,
      isTest: schema.players.isTest,
    })
    .from(schema.matchPlayers)
    .innerJoin(
      schema.players,
      eq(schema.players.id, schema.matchPlayers.playerId),
    )
    .where(eq(schema.matchPlayers.matchId, m.id));
  // Jogadores de teste (sem conta Steam) ficam de fora: o servidor só recebe
  // quem é de verdade, e dá para testar com 1 pessoa (inicia com css_start).
  const missing = roster
    .filter((r) => !r.steamId && !r.isTest)
    .map((r) => r.nickname);
  if (missing.length)
    return { ok: false, error: "Jogadores sem SteamID no perfil.", missing };

  const maps = await db
    .select({
      slug: schema.maps.slug,
      teamAStartSide: schema.matchMaps.teamAStartSide,
    })
    .from(schema.matchMaps)
    .innerJoin(schema.maps, eq(schema.maps.id, schema.matchMaps.mapId))
    .where(eq(schema.matchMaps.matchId, m.id))
    .orderBy(asc(schema.matchMaps.order));
  if (!maps.length) return { ok: false, error: "Partida sem mapas." };

  const nick = (id: string | null) =>
    roster.find((r) => r.id === id)?.nickname ?? "?";
  const players: Record<Team, Record<string, string>> = { A: {}, B: {} };
  for (const r of roster)
    if (r.steamId) players[r.team][r.steamId] = r.nickname;
  return {
    ok: true,
    config: buildMatchConfig({
      serverMatchId,
      teamName: { A: nick(m.captainA), B: nick(m.captainB) },
      players,
      maps,
      eventsUrl,
      token,
    }),
  };
}

/** Aplica um evento. Devolve o que fez (para log). Eventos de partida fora de jogo são ignorados. */
export async function applyMatchzyEvent(
  db: AnyDb,
  ev: MatchzyEvent,
): Promise<string> {
  const row = await matchByServerId(db, ev.matchid);
  if (!row) return "partida desconhecida";
  if (row.lobby.status !== "live") return "partida não está em jogo";
  const matchId = row.match.id;

  if (ev.event === "round_end") {
    const all = [...ev.team1.players, ...ev.team2.players];
    if (!all.length) return "sem stats";
    const known = await db
      .select({ id: schema.players.id, steamId: schema.players.steamId64 })
      .from(schema.matchPlayers)
      .innerJoin(
        schema.players,
        eq(schema.players.id, schema.matchPlayers.playerId),
      )
      .where(
        and(
          eq(schema.matchPlayers.matchId, matchId),
          inArray(
            schema.players.steamId64,
            all.map((p) => p.steamid),
          ),
        ),
      );
    const bySteam = new Map(known.map((k) => [k.steamId, k.id]));
    const values = all
      .filter((p) => bySteam.has(p.steamid))
      .map((p) => ({
        matchId,
        mapOrder: ev.map_number + 1,
        playerId: bySteam.get(p.steamid)!,
        kills: p.stats.kills,
        deaths: p.stats.deaths,
        assists: p.stats.assists,
        damage: p.stats.damage,
        headshotKills: p.stats.headshot_kills,
        roundsPlayed: p.stats.rounds_played,
        mvps: p.stats.mvp ?? 0,
        aces: p.stats["5k"] ?? 0,
      }));
    if (!values.length) return "nenhum jogador reconhecido";
    const s = schema.matchPlayerMapStats;
    await db
      .insert(s)
      .values(values)
      .onConflictDoUpdate({
        target: [s.matchId, s.mapOrder, s.playerId],
        set: {
          kills: sql`excluded.kills`,
          deaths: sql`excluded.deaths`,
          assists: sql`excluded.assists`,
          damage: sql`excluded.damage`,
          headshotKills: sql`excluded.headshot_kills`,
          roundsPlayed: sql`excluded.rounds_played`,
          mvps: sql`excluded.mvps`,
          aces: sql`excluded.aces`,
          updatedAt: sql`now()`,
        },
      });
    return `stats de ${values.length} jogadores`;
  }

  if (ev.event === "map_result") {
    const a = ev.team1.score;
    const b = ev.team2.score;
    if (a === b) return "mapa empatado, placar fica para o organizador";
    const mm = schema.matchMaps;
    await db
      .update(mm)
      .set({ scoreA: a, scoreB: b })
      .where(and(eq(mm.matchId, matchId), eq(mm.order, ev.map_number + 1)));
    return `placar do mapa ${ev.map_number + 1}: ${a} x ${b}`;
  }

  // series_end: grava os totais de cada jogador e encerra (notas, ranking).
  const s = schema.matchPlayerMapStats;
  const stats = await db.select().from(s).where(eq(s.matchId, matchId));
  const byPlayer = new Map<string, typeof stats>();
  for (const r of stats)
    byPlayer.set(r.playerId, [...(byPlayer.get(r.playerId) ?? []), r]);
  for (const [playerId, rows] of byPlayer) {
    const t = aggregateStats(rows);
    await db
      .update(schema.matchPlayers)
      .set({
        kills: t.kills,
        deaths: t.deaths,
        assists: t.assists,
        adr: t.adr?.toFixed(1) ?? null,
        hsPct: t.hsPct?.toFixed(1) ?? null,
      })
      .where(
        and(
          eq(schema.matchPlayers.matchId, matchId),
          eq(schema.matchPlayers.playerId, playerId),
        ),
      );
  }
  const fallback = teamFromMatchzy(ev.winner.team) ?? undefined;
  const r = await finishMatchTx(db, row.lobby.id, fallback);
  return r.ok
    ? `partida encerrada, vitória do time ${r.winner}`
    : `não encerrou: ${r.error}`;
}
