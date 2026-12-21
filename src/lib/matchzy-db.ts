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
import { matchDataQuality } from "./history";
import { seriesWinnerOf } from "./result";
import { finishMatchTx, maxRoundsByMapTx, type FinishOpts } from "./result-db";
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
  opts: FinishOpts,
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
  const r = await finishMatchTx(db, lobbyId, opts);
  if (!r.ok) return `não encerrou: ${r.error}`;
  const why =
    r.noRating === "incompleta"
      ? " (sem Rating no RP: faltaram stats do servidor)"
      : r.noRating === "antecipada"
        ? " (sem Rating no RP: encerramento antecipado)"
        : "";
  return `partida encerrada, vitória do time ${r.winner}${why}`;
}

/** Texto do log de um round_end aplicado; a trava de fim de partida procura por ele. */
export function roundResultText(round: number, mapOrder: number, a: number, b: number, n: number) {
  return `round ${round} do mapa ${mapOrder} (${a} x ${b}), stats de ${n} jogadores`;
}

type Row = NonNullable<Awaited<ReturnType<typeof matchByServerId>>>;
type FinishCtx = {
  /** round_end que acabou de ser aplicado (ainda sem resultado no log). */
  appliedRound?: { map: number; round: number };
  /** Vencedor do map_result que está sendo aplicado agora. */
  mapWinner?: { map: number; team: Team | null };
  /** Vencedor do series_end que está sendo aplicado agora. */
  seriesEnd?: { team: Team | null; none: boolean };
  /** Fim da espera do series_end: encerra mesmo sem as stats finais (sem Rating). */
  force?: boolean;
};
type FinishTry = { done: boolean; waiting: boolean; msg: string };

/** Vencedor de um evento do MatchZy: time, nenhum ("none") ou desconhecido. */
function eventWinner(payload: unknown): { team: Team | null; none: boolean } {
  const t = String((payload as { winner?: { team?: unknown } } | null)?.winner?.team ?? "");
  return { team: teamFromMatchzy(t), none: t === "none" };
}

/**
 * Encerra a partida pelo servidor só quando dá para confiar nos dados:
 * a série está decidida e, em cada mapa jogado, o acumulado do último round
 * (maior rounds_played = placar) foi gravado e o round_end dele aplicado.
 * Sem isso espera o round atrasado (cada round_end chama de novo). Rendição,
 * W.O. e encerramento pelo admin fecham com o resultado, sem Rating no RP.
 * Nenhuma transação fica aberta aqui: só leituras soltas e, no fim,
 * finishMatchTx (que trava e confere tudo de novo).
 */
async function tryFinishFromServer(db: AnyDb, row: Row, ctx: FinishCtx): Promise<FinishTry> {
  const matchId = row.match.id;
  const sid = row.match.serverMatchId;
  const mm = schema.matchMaps;
  const e = schema.matchzyEvents;
  const nothing: FinishTry = { done: false, waiting: false, msg: "" };
  const maps = (
    await db
      .select({ order: mm.order, scoreA: mm.scoreA, scoreB: mm.scoreB })
      .from(mm)
      .where(eq(mm.matchId, matchId))
  ).sort((x, y) => x.order - y.order);
  // Sem placar de mapa e sem series_end neste evento: não há o que encerrar
  // (é o caso de todo round_end no meio do jogo; evita ler o log à toa).
  if (!ctx.seriesEnd && !maps.some((m) => m.scoreA !== null && m.scoreB !== null))
    return nothing;

  const results = await db
    .select({ event: e.event, mapNumber: e.mapNumber, payload: e.payload })
    .from(e)
    .where(and(eq(e.serverMatchId, sid), inArray(e.event, ["map_result", "series_end"])))
    .orderBy(asc(e.id));
  // Vencedor de cada mapa: o do servidor (map_result), senão o do placar.
  const serverWinner = new Map<number, Team | null>();
  for (const l of results)
    if (l.event === "map_result" && l.mapNumber !== null && l.payload)
      serverWinner.set(l.mapNumber + 1, eventWinner(l.payload).team);
  if (ctx.mapWinner) serverWinner.set(ctx.mapWinner.map, ctx.mapWinner.team);
  const winners = maps.map((m) =>
    m.scoreA === null || m.scoreB === null
      ? null
      : (serverWinner.get(m.order) ?? (m.scoreA > m.scoreB ? "A" : "B")),
  );
  const decided = seriesWinnerOf(row.match.format, winners);
  let end = ctx.seriesEnd ?? null;
  for (const l of results) if (!end && l.event === "series_end" && l.payload) end = eventWinner(l.payload);
  if (!decided && end?.none)
    return { ...nothing, msg: "o servidor encerrou a série sem vencedor (cancelada): o organizador cancela o lobby" };
  const winner = decided ?? end?.team ?? null;
  if (!winner) return nothing;

  // Mapas que contam: os jogados até o mapa que decidiu a série.
  const lastIdx = decided
    ? winners.findIndex((_, i) => seriesWinnerOf(row.match.format, winners.slice(0, i + 1)) !== null)
    : maps.length - 1;
  const counted = maps
    .slice(0, lastIdx + 1)
    .filter((m) => m.scoreA !== null && m.scoreB !== null)
    .map((m) => ({ order: m.order, scoreA: m.scoreA!, scoreB: m.scoreB! }));
  const maxRounds = await maxRoundsByMapTx(db, matchId);
  // round_end do último round de cada mapa já aplicado (resultado gravado no log).
  const finals = counted.length
    ? await db
        .select({ result: e.result })
        .from(e)
        .where(
          and(
            eq(e.serverMatchId, sid),
            eq(e.event, "round_end"),
            or(...counted.map((m) => sql`${e.result} like ${`round ${m.scoreA + m.scoreB} do mapa ${m.order} (%`}`)),
          ),
        )
    : [];
  const applied = (order: number, total: number) =>
    (ctx.appliedRound?.map === order && ctx.appliedRound.round === total) ||
    finals.some((f) => (f.result ?? "").startsWith(`round ${total} do mapa ${order} (`));
  const checks = counted.map((m) => ({
    ...m,
    maxRounds: maxRounds.get(m.order) ?? null,
    finalApplied: applied(m.order, m.scoreA + m.scoreB),
    serverWinner: serverWinner.get(m.order) ?? null,
  }));
  const quality = matchDataQuality(checks);
  // Falta o placar de algum mapa (só o series_end decidiu) ou o último round.
  const incomplete = !decided || (quality.hasStats && !quality.complete);
  if (incomplete && !ctx.force) {
    const missing = checks.find((c) => (c.maxRounds ?? -1) < c.scoreA + c.scoreB || !c.finalApplied);
    return {
      done: false,
      waiting: true,
      msg: !decided ? "aguardando o placar do mapa" : `aguardando o último round do mapa ${missing?.order ?? "?"}`,
    };
  }
  const msg = await finishFromServer(db, matchId, row.lobby.id, {
    winner,
    rating: !incomplete,
    early: quality.early,
  });
  return { done: msg.startsWith("partida encerrada"), waiting: false, msg };
}

/** Quanto o series_end espera pelo último round atrasado antes de fechar sem Rating. */
export const SERIES_END_WAIT = { totalMs: 30_000, stepMs: 2_000 };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Aplica um evento. Devolve o que fez (para o log). Tudo é idempotente: o
 * mesmo evento duas vezes, ou fora de ordem, deixa o banco igual. Eventos de
 * partida que não está em jogo são ignorados (ex.: organizador já encerrou).
 */
export async function applyMatchzyEvent(
  db: AnyDb,
  ev: MatchzyEvent,
  wait: { totalMs: number; stepMs: number } = SERIES_END_WAIT,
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
    let msg = roundResultText(round, mapOrder, ev.team1.score, ev.team2.score, n);
    // O map_result pode ter chegado antes deste último round: confere de novo.
    const t = await tryFinishFromServer(db, row, { appliedRound: { map: mapOrder, round } });
    if (t.done) msg += `; ${t.msg}`;
    return msg;
  }

  if (ev.event === "map_result") {
    const mapOrder = ev.map_number + 1;
    // O MatchZy manda o map_result sempre com a lista de jogadores vazia: as
    // stats finais vêm do último round_end. Fica por compatibilidade.
    await upsertMapStats(db, matchId, mapOrder, [
      ...ev.team1.players,
      ...ev.team2.players,
    ]);
    const a = ev.team1.score;
    const b = ev.team2.score;
    if (a === b) return "mapa empatado, placar fica para o organizador";
    const w = eventWinner(ev);
    if (w.none)
      return `mapa ${mapOrder} encerrado pelo servidor sem vencedor (${a} x ${b}); placar não gravado`;
    const mm = schema.matchMaps;
    await db
      .update(mm)
      .set({ scoreA: a, scoreB: b })
      .where(and(eq(mm.matchId, matchId), eq(mm.order, mapOrder)));
    let msg = `placar do mapa ${mapOrder}: ${a} x ${b}`;
    const t = await tryFinishFromServer(db, row, { mapWinner: { map: mapOrder, team: w.team } });
    if (t.msg) msg += `; ${t.msg}`;
    return msg;
  }

  // series_end: chega ~2 s depois do map_result. Não encerra à força: espera
  // até wait.totalMs pelo último round (ou placar) atrasado, conferindo o banco
  // a cada wait.stepMs sem transação aberta. Se não vier, fecha só com o
  // resultado, sem Rating no RP.
  const end = eventWinner(ev);
  const deadline = Date.now() + wait.totalMs;
  for (;;) {
    const cur = await matchByServerId(db, ev.matchid);
    if (!cur || cur.lobby.status !== "live") return "partida já encerrada";
    const t = await tryFinishFromServer(db, cur, { seriesEnd: end });
    if (!t.waiting) return t.msg || "série encerrada; nada a fazer";
    if (Date.now() >= deadline) {
      const f = await tryFinishFromServer(db, cur, { seriesEnd: end, force: true });
      return `${t.msg}; tempo esgotado: ${f.msg}`;
    }
    await sleep(wait.stepMs);
  }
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
