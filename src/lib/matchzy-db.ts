/** MatchZy no banco: monta a config da partida e aplica os eventos do servidor. */
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { demoUploadUrl } from "./demos";
import type { AnyDb } from "./lobby-db";
import {
  aggregateStats,
  detailStats,
  buildMatchConfig,
  teamFromMatchzy,
  type MatchzyEvent,
} from "./matchzy";
import { seriesWinner } from "./result";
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
      demoUploadUrl: demoUploadUrl(),
    }),
  };
}

type StatsPlayer = Extract<MatchzyEvent, { event: "round_end" }>["team1"]["players"][number];

/**
 * Grava o acumulado de cada jogador no mapa. Evento atrasado (com menos rounds
 * jogados do que o que já está salvo) não apaga o mais novo.
 */
async function upsertMapStats(
  db: AnyDb,
  matchId: string,
  mapOrder: number,
  all: StatsPlayer[],
): Promise<number> {
  if (!all.length) return 0;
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
      mapOrder,
      playerId: bySteam.get(p.steamid)!,
      kills: p.stats.kills,
      deaths: p.stats.deaths,
      assists: p.stats.assists,
      damage: p.stats.damage,
      headshotKills: p.stats.headshot_kills,
      roundsPlayed: p.stats.rounds_played,
      mvps: p.stats.mvp ?? 0,
      aces: p.stats["5k"] ?? 0,
      ...detailStats(p.stats),
    }));
  if (!values.length) return 0;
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
        k1: sql`excluded.k1`,
        k2: sql`excluded.k2`,
        k3: sql`excluded.k3`,
        k4: sql`excluded.k4`,
        firstKills: sql`excluded.first_kills`,
        firstDeaths: sql`excluded.first_deaths`,
        kastRounds: sql`excluded.kast_rounds`,
        clutchesWon: sql`excluded.clutches_won`,
        utilityDamage: sql`excluded.utility_damage`,
        flashAssists: sql`excluded.flash_assists`,
        tradeKills: sql`excluded.trade_kills`,
        updatedAt: sql`now()`,
      },
      setWhere: sql`excluded.rounds_played >= ${s.roundsPlayed}`,
    });
  return values.length;
}

/** Soma as stats dos mapas em cada jogador e encerra a partida (notas, ranking). */
async function finishFromServer(
  db: AnyDb,
  matchId: string,
  lobbyId: string,
  fallback?: Team,
): Promise<string> {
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
  const r = await finishMatchTx(db, lobbyId, fallback);
  return r.ok
    ? `partida encerrada, vitória do time ${r.winner}`
    : `não encerrou: ${r.error}`;
}

/**
 * Aplica um evento. Devolve o que fez (para o log). Tudo é idempotente: o
 * mesmo evento duas vezes, ou fora de ordem, deixa o banco igual. Eventos de
 * partida que não está em jogo são ignorados (ex.: organizador já encerrou).
 */
export async function applyMatchzyEvent(
  db: AnyDb,
  ev: MatchzyEvent,
): Promise<string> {
  const row = await matchByServerId(db, ev.matchid);
  if (!row) return "partida desconhecida";
  if (row.lobby.status !== "live") return "partida não está em jogo";
  const matchId = row.match.id;
  const m = schema.matches;

  if (ev.event === "round_end") {
    const mapOrder = ev.map_number + 1;
    // Pelo placar: o round_number mudou de 1 para 0 no primeiro round no MatchZy 0.9.1.
    const round = ev.team1.score + ev.team2.score;
    // Placar ao vivo: só avança (round atrasado não volta o placar).
    await db
      .update(m)
      .set({
        liveMap: mapOrder,
        liveRound: round,
        liveScoreA: ev.team1.score,
        liveScoreB: ev.team2.score,
      })
      .where(
        and(
          eq(m.id, matchId),
          or(
            sql`${m.liveMap} is null`,
            sql`${m.liveMap} < ${mapOrder}`,
            and(eq(m.liveMap, mapOrder), sql`${m.liveRound} <= ${round}`),
          ),
        ),
      );
    const n = await upsertMapStats(db, matchId, mapOrder, [
      ...ev.team1.players,
      ...ev.team2.players,
    ]);
    return `round ${round} do mapa ${mapOrder} (${ev.team1.score} x ${ev.team2.score}), stats de ${n} jogadores`;
  }

  if (ev.event === "map_result") {
    const mapOrder = ev.map_number + 1;
    // O map_result traz as stats finais do mapa: cobre um round_end perdido.
    await upsertMapStats(db, matchId, mapOrder, [
      ...ev.team1.players,
      ...ev.team2.players,
    ]);
    const a = ev.team1.score;
    const b = ev.team2.score;
    if (a === b) return "mapa empatado, placar fica para o organizador";
    const mm = schema.matchMaps;
    await db
      .update(mm)
      .set({ scoreA: a, scoreB: b })
      .where(and(eq(mm.matchId, matchId), eq(mm.order, mapOrder)));
    let msg = `placar do mapa ${mapOrder}: ${a} x ${b}`;
    // Série decidida (MD1 ou 2 mapas na MD3): encerra já, sem esperar o
    // series_end, que pode não chegar (o MatchZy não reenvia).
    const maps = await db
      .select({ order: mm.order, scoreA: mm.scoreA, scoreB: mm.scoreB })
      .from(mm)
      .where(eq(mm.matchId, matchId));
    if (seriesWinner(row.match.format, maps))
      msg += `; ${await finishFromServer(db, matchId, row.lobby.id)}`;
    return msg;
  }

  // series_end: normalmente a partida já fechou no map_result; aqui fecha se
  // faltou algum placar, usando o vencedor que o servidor informou.
  const fallback = teamFromMatchzy(ev.winner.team) ?? undefined;
  return finishFromServer(db, matchId, row.lobby.id, fallback);
}

/**
 * Registra o evento no log. Devolve false se o mesmo corpo já chegou antes
 * (o MatchZy às vezes manda duas vezes): aí não aplica de novo.
 */
export async function recordMatchzyEvent(
  db: AnyDb,
  e: {
    serverMatchId: number;
    event: string;
    mapNumber: number | null;
    roundNumber: number | null;
    bodyHash: string;
    payload: unknown;
  },
): Promise<{ id: number } | null> {
  const [row] = await db
    .insert(schema.matchzyEvents)
    .values({ ...e, payload: e.payload ?? null })
    .onConflictDoNothing({ target: schema.matchzyEvents.bodyHash })
    .returning({ id: schema.matchzyEvents.id });
  if (!row) return null;
  // Sinal de vida do servidor para a página do lobby.
  await db
    .update(schema.matches)
    .set({ serverEventAt: new Date() })
    .where(
      and(
        eq(schema.matches.serverMatchId, e.serverMatchId),
        // No máximo uma vez a cada 20 s: cada mudança recarrega a página de quem vê o lobby.
        sql`(${schema.matches.serverEventAt} is null or ${schema.matches.serverEventAt} < now() - interval '20 seconds')`,
      ),
    );
  return row;
}

export async function setMatchzyEventResult(
  db: AnyDb,
  id: number,
  result: string,
  /** Falhou ao aplicar: libera o hash para o mesmo evento poder ser mandado de novo. */
  failed = false,
) {
  const e = schema.matchzyEvents;
  await db
    .update(e)
    .set({
      result: result.slice(0, 300),
      ...(failed ? { bodyHash: sql`${e.bodyHash} || ':falhou:' || ${e.id}` } : {}),
    })
    .where(eq(e.id, id));
}
