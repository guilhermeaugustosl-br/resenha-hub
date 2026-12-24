/**
 * Partida liberada → servidor → página da partida, no banco.
 *
 * - releaseMatchTx: grava a liberação UMA vez (trava do lobby + released_at),
 *   recusa se o mesmo servidor já tem outra partida liberada em andamento.
 * - recordTimeline: linha do tempo idempotente (match_events.dedupe_key).
 * - pollServer: lê o servidor por RCON no máximo a cada POLL_GAP_MS por
 *   partida, não importa quantas pessoas estejam com a página aberta.
 */
import { and, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { lockLobby, type AnyDb } from "./lobby-db";
import {
  nextSnapshot,
  parseClients,
  parseGet5Status,
  type ServerSnapshot,
  type TimelineEvent,
} from "./server-state";
import { teamFromMatchzy, type MatchzyEvent } from "./matchzy";
import { applyArrival } from "./complete-db";

export const POLL_GAP_MS = 8_000;
/** Depois de senha recusada, espera isto antes de tentar de novo (evita ban do IP). */
export const REFUSED_PAUSE_MS = 10 * 60_000;

type Fail = { ok: false; error: string };

export async function recordTimeline(
  db: AnyDb,
  matchId: string,
  events: TimelineEvent[],
  at?: Date,
): Promise<number> {
  if (!events.length) return 0;
  const rows = await db
    .insert(schema.matchEvents)
    .values(
      events.map((e) => ({
        matchId,
        kind: e.kind.slice(0, 40),
        playerId: e.playerId ?? null,
        detail: e.detail?.slice(0, 200) ?? null,
        dedupeKey: e.dedupeKey.slice(0, 120),
        ...(at ? { createdAt: at } : {}),
      })),
    )
    .onConflictDoNothing()
    .returning({ id: schema.matchEvents.id });
  return rows.length;
}

/**
 * "Partida liberada". Só uma vez por partida: clique repetido, dois
 * organizadores ao mesmo tempo ou aba antiga devolvem `already: true` e não
 * mandam nada de novo ao servidor.
 */
export async function releaseMatchTx(
  db: AnyDb,
  lobbyId: string,
  actorId: string,
  now = new Date(),
): Promise<
  | Fail
  | {
      ok: true;
      already: boolean;
      matchId: string;
      serverMatchId: number;
      serverId: string | null;
    }
> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (!lobby) return { ok: false, error: "Lobby não encontrado." };
    if (lobby.status !== "live")
      return { ok: false, error: "A partida precisa estar em jogo (veto ou sorteio feito)." };
    const [m] = await tx
      .select()
      .from(schema.matches)
      .where(eq(schema.matches.lobbyId, lobbyId))
      .limit(1);
    if (!m) return { ok: false, error: "Partida não encontrada." };
    const base = { matchId: m.id, serverMatchId: m.serverMatchId, serverId: lobby.serverId };
    if (m.releasedAt) return { ok: true, already: true, ...base };
    if (!lobby.serverId) return { ok: false, error: "Este lobby não tem servidor definido." };

    // Trava o servidor: dois lobbies liberando ao mesmo tempo ficam em fila,
    // senão os dois passariam pela checagem abaixo.
    await tx
      .select({ id: schema.gameServers.id })
      .from(schema.gameServers)
      .where(eq(schema.gameServers.id, lobby.serverId))
      .for("update");
    // Um servidor, uma partida: outra liberada e não encerrada ocupa o MatchZy
    // (era o caso do "expulso do servidor": o servidor ficou com a partida
    // anterior carregada e barrou quem não estava nela).
    const [busy] = await tx
      .select({ lobbyId: schema.lobbies.id })
      .from(schema.matches)
      .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
      .where(
        and(
          eq(schema.lobbies.serverId, lobby.serverId),
          eq(schema.lobbies.status, "live"),
          isNotNull(schema.matches.releasedAt),
          isNull(schema.matches.finishedAt),
          ne(schema.matches.id, m.id),
        ),
      )
      .limit(1);
    if (busy)
      return {
        ok: false,
        error: "O servidor está com outra partida liberada em andamento. Encerre ou cancele aquele lobby antes.",
      };

    await tx
      .update(schema.matches)
      .set({ releasedAt: now, releasedBy: actorId })
      .where(eq(schema.matches.id, m.id));
    await recordTimeline(tx, m.id, [{ kind: "released", dedupeKey: "released" }], now);
    await tx.insert(schema.auditLog).values({
      actorId,
      action: "match.server_released",
      entity: "lobbies",
      entityId: lobbyId,
      data: { matchId: m.id },
    });
    return { ok: true, already: false, ...base };
  });
}

/** Roster com SteamID (jogadores de teste ficam sem: não entram no servidor). */
export async function matchRoster(db: AnyDb, matchId: string) {
  return db
    .select({
      playerId: schema.matchPlayers.playerId,
      steamId: schema.players.steamId64,
      team: schema.matchPlayers.team,
    })
    .from(schema.matchPlayers)
    .innerJoin(schema.players, eq(schema.players.id, schema.matchPlayers.playerId))
    .where(eq(schema.matchPlayers.matchId, matchId));
}

export type RunMany = (commands: string[]) => Promise<string[]>;

/**
 * Lê o servidor (get5_status + status_json) e grava presença e linha do
 * tempo. Devolve false quando outra leitura recente já cobre esta.
 */
export async function pollServer(
  db: AnyDb,
  matchId: string,
  run: RunMany,
  now = new Date(),
  refusedMessage = "Senha RCON recusada",
): Promise<boolean> {
  // Trava por partida: só uma leitura a cada POLL_GAP_MS, quem chegar depois só lê o banco.
  const gap = new Date(now.getTime() - POLL_GAP_MS);
  const claimed = await db
    .update(schema.matches)
    .set({ serverPolledAt: now })
    .where(
      and(
        eq(schema.matches.id, matchId),
        isNotNull(schema.matches.releasedAt),
        isNull(schema.matches.finishedAt),
        or(isNull(schema.matches.serverPolledAt), // Date direto no sql`` quebra no driver postgres-js ("Failed query"): vai como texto.
          sql`${schema.matches.serverPolledAt} < ${gap.toISOString()}::timestamptz`),
      ),
    )
    .returning({ state: schema.matches.serverState, serverMatchId: schema.matches.serverMatchId });
  if (!claimed.length) return false;
  const prev = (claimed[0].state as ServerSnapshot | null) ?? null;
  if (prev?.refused && now.getTime() - new Date(prev.at).getTime() < REFUSED_PAUSE_MS) return false;

  const roster = await matchRoster(db, matchId);
  let read: Parameters<typeof nextSnapshot>[2];
  try {
    // mp_force_pick_time 1 de novo a cada leitura: a troca de mapa do MatchZy
    // recarrega a config do modo e volta para 15 s (tela de escolher lado).
    const [g, s] = await run(["get5_status", "status_json", "mp_force_pick_time 1"]);
    read = { get5: parseGet5Status(g ?? ""), clients: parseClients(s ?? "") };
  } catch (e) {
    const msg = (e as Error).message;
    read = {
      get5: null,
      clients: null,
      error: msg.slice(0, 160),
      refused: msg.startsWith(refusedMessage),
    };
  }
  const { snapshot, events } = nextSnapshot(prev, roster, read, now, claimed[0].serverMatchId);
  await db
    .update(schema.matches)
    .set({ serverState: snapshot })
    .where(eq(schema.matches.id, matchId));
  await recordTimeline(db, matchId, events, now);
  // Tempo de entrada: pontos de quem atrasou, início automático, saída aos 10 min.
  if (!read.error) await applyArrival(db, matchId, snapshot, run, now, prev?.at ? new Date(prev.at) : null);
  return true;
}

/** Linha do tempo a partir dos eventos HTTP do MatchZy (início, rounds, mapa, série). */
export async function timelineFromMatchzy(
  db: AnyDb,
  matchId: string,
  body: unknown,
  known: MatchzyEvent | null,
  now = new Date(),
): Promise<void> {
  const b = (body ?? {}) as Record<string, unknown>;
  const map = Number(b.map_number ?? 0) || 0;
  const ev: TimelineEvent[] = [];
  if (b.event === "going_live") ev.push({ kind: "going_live", dedupeKey: `going_live:${map}` });
  if (known?.event === "round_end") {
    // Pelo placar: o round_number mudou de 1 para 0 no primeiro round no MatchZy 0.9.1.
    const r = known.team1.score + known.team2.score;
    ev.push({
      kind: "round_end",
      detail: `${r} · ${known.team1.score} x ${known.team2.score}`,
      dedupeKey: `round:${known.map_number}:${r}`,
    });
  }
  if (known?.event === "map_result")
    ev.push({
      kind: "map_result",
      detail: `${known.team1.score} x ${known.team2.score}`,
      dedupeKey: `map:${known.map_number}`,
    });
  if (known?.event === "series_end") {
    const w = teamFromMatchzy(known.winner.team);
    ev.push({
      kind: "series_end",
      detail: `${known.team1_series_score} x ${known.team2_series_score}${w ? ` · vitória do time ${w}` : ""}`,
      dedupeKey: "series_end",
    });
  }
  await recordTimeline(db, matchId, ev, now);
}

/** A página precisa saber se o servidor já confirmou o início (going_live ou um round). */
export async function timelineFor(db: AnyDb, matchId: string, limit = 200) {
  return db
    .select({
      id: schema.matchEvents.id,
      kind: schema.matchEvents.kind,
      playerId: schema.matchEvents.playerId,
      detail: schema.matchEvents.detail,
      createdAt: schema.matchEvents.createdAt,
    })
    .from(schema.matchEvents)
    .where(eq(schema.matchEvents.matchId, matchId))
    .orderBy(schema.matchEvents.createdAt, schema.matchEvents.id)
    .limit(limit);
}
