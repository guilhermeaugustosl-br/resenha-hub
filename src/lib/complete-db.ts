/**
 * Tempo de entrada (arrival.ts) e complete, no banco.
 *
 * - applyArrival: roda a cada leitura do servidor (pollServer). Tira pontos de
 *   quem não entrou no aquecimento, manda o servidor começar e tira da partida
 *   quem não entrou em 10 min (a vaga fica aberta).
 * - requestCompleteTx: capitão ou admin pede complete para a vaga de quem não
 *   está no servidor.
 * - fillCompleteTx: quem clicar primeiro em Completar entra no time, no meio
 *   da partida, sem cancelar nada. Quem saiu é tirado do servidor na hora.
 */
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import * as schema from "@/db/schema";
import { arrivalPlan, arrivalTimes, warmupNoticeMinutes, type ArrivalPlayer } from "./arrival";
import { timeBR } from "./format";
import type { AnyDb } from "./lobby-db";
import type { RunMany } from "./match-flow-db";
import { recordTimeline } from "./match-flow-db";
import { hasRole, type Role } from "./permissions";
import { arrivalKickText, completeCallText } from "./notifications";
import { notifyManyTx } from "./notifications-db";
import { recordFaltaTx } from "./penalties-db";
import { sayCommand } from "./server-log";
import type { ServerSnapshot } from "./server-state";

type Fail = { ok: false; error: string };
const sub = schema.matchSubstitutions;

/** Nome que vai no comando do console: sem aspas nem ";" (o plugin executa como comando). */
const cleanNick = (s: string) => s.replace(/["';\r\n\\]/g, "").slice(0, 32) || "jogador";
const team1or2 = (t: "A" | "B") => (t === "A" ? "team1" : "team2");
/** No intervalo o MatchZy recusa adicionar e tirar jogador: tenta de novo depois. */
const halftime = (out: string | undefined) => /halftime/i.test(out ?? "");

/** Quem completou e desde quando (o tempo dele conta dali). */
async function filledSince(db: AnyDb, matchId: string): Promise<Map<string, Date>> {
  const rows = await db
    .select({ playerId: sub.inPlayerId, at: sub.filledAt })
    .from(sub)
    .where(and(eq(sub.matchId, matchId), isNotNull(sub.filledAt)));
  return new Map(rows.map((r) => [r.playerId!, r.at!]));
}

/** Tira da partida e do lobby, deixa a vaga aberta. Dentro de uma transação. */
async function removeFromMatchTx(
  tx: AnyDb,
  m: { id: string; lobbyId: string },
  playerId: string,
  team: "A" | "B",
  requested?: { by: string; at: Date },
) {
  await tx
    .delete(schema.matchPlayers)
    .where(and(eq(schema.matchPlayers.matchId, m.id), eq(schema.matchPlayers.playerId, playerId)));
  await tx
    .delete(schema.lobbyPlayers)
    .where(and(eq(schema.lobbyPlayers.lobbyId, m.lobbyId), eq(schema.lobbyPlayers.playerId, playerId)));
  await tx
    .insert(sub)
    .values({
      matchId: m.id,
      team,
      outPlayerId: playerId,
      ...(requested ? { requestedBy: requested.by, requestedAt: requested.at } : {}),
    })
    .onConflictDoNothing();
}

/**
 * Regras do tempo de entrada, depois de gravar a leitura do servidor. Cada
 * ação passa uma vez só (chave na linha do tempo).
 */
export async function applyArrival(
  db: AnyDb,
  matchId: string,
  snapshot: ServerSnapshot,
  run: RunMany,
  now = new Date(),
  /** Hora da leitura anterior (para avisar cada minuto do aquecimento uma vez). */
  prevAt: Date | null = null,
): Promise<void> {
  const [m] = await db
    .select({
      id: schema.matches.id,
      lobbyId: schema.matches.lobbyId,
      releasedAt: schema.matches.releasedAt,
      finishedAt: schema.matches.finishedAt,
      practice: schema.matches.practice,
      serverMatchId: schema.matches.serverMatchId,
    })
    .from(schema.matches)
    .where(eq(schema.matches.id, matchId))
    .limit(1);
  if (!m?.releasedAt || m.finishedAt) return;
  const roster = await db
    .select({
      playerId: schema.matchPlayers.playerId,
      team: schema.matchPlayers.team,
      steamId: schema.players.steamId64,
    })
    .from(schema.matchPlayers)
    .innerJoin(schema.players, eq(schema.players.id, schema.matchPlayers.playerId))
    .where(and(eq(schema.matchPlayers.matchId, matchId), isNotNull(schema.players.steamId64)));
  const since = await filledSince(db, matchId);
  const players: ArrivalPlayer[] = roster.map((r) => ({
    playerId: r.playerId,
    team: r.team,
    since: since.get(r.playerId) ?? m.releasedAt!,
  }));
  const g = snapshot.get5?.matchId === m.serverMatchId ? snapshot.get5 : null;
  const plan = arrivalPlan({
    releasedAt: m.releasedAt,
    now,
    players,
    presence: snapshot.presence,
    clientsKnown: snapshot.clientsKnown,
    gamestate: g?.gamestate ?? null,
  });

  for (const playerId of plan.late) {
    await db.transaction(async (t) => {
      const tx = t as AnyDb;
      const n = await recordTimeline(tx, matchId, [{ kind: "player_late", playerId, dedupeKey: `late:${playerId}` }], now);
      // Treino não tira pontos (mesma regra do check-in).
      if (n && !m.practice) await recordFaltaTx(tx, { playerId, reason: "no_show", lobbyId: m.lobbyId, actorId: null, now });
    });
  }

  if (plan.start) {
    const n = await recordTimeline(db, matchId, [{ kind: "auto_start", dedupeKey: "auto_start" }], now);
    if (n) await run([sayCommand("Fim do aquecimento: partida começando."), "css_start"]).catch(() => null);
  } else if (g?.gamestate === "warmup") {
    // Tempo do aquecimento no chat do jogo, a cada minuto.
    const left = warmupNoticeMinutes(m.releasedAt, prevAt, now);
    if (left !== null) {
      const at = timeBR.format(arrivalTimes(m.releasedAt).startAt);
      await run([
        sayCommand(
          `Aquecimento: a partida começa sozinha em ${left} min (${at}). Quem não entrar até lá perde pontos de comprometimento. Todos dentro? Deem .ready`,
        ),
      ]).catch(() => null);
    }
  }

  for (const playerId of plan.kick) {
    const r = roster.find((x) => x.playerId === playerId)!;
    const [out] = await run([`matchzy_removeplayer ${r.steamId}`]).catch(() => [""]);
    if (halftime(out)) continue;
    await db.transaction(async (t) => {
      const tx = t as AnyDb;
      const n = await recordTimeline(tx, matchId, [{ kind: "player_kicked", playerId, dedupeKey: `kick:${playerId}` }], now);
      if (!n) return;
      await removeFromMatchTx(tx, m, playerId, r.team);
      await tx.insert(schema.auditLog).values({
        actorId: null,
        action: "match.arrival_kick",
        entity: "matches",
        entityId: matchId,
        data: { playerId },
      });
      await notifyManyTx(tx, [playerId], arrivalKickText(matchId));
    });
  }

  await maybeUnpause(db, matchId, snapshot, run, now);
}

/** Pausa aberta pelo site (complete_paused sem complete_unpaused depois). */
async function openPause(db: AnyDb, matchId: string): Promise<{ n: number; at: Date } | null> {
  const ev = await db
    .select({ kind: schema.matchEvents.kind, key: schema.matchEvents.dedupeKey, at: schema.matchEvents.createdAt })
    .from(schema.matchEvents)
    .where(
      and(
        eq(schema.matchEvents.matchId, matchId),
        inArray(schema.matchEvents.kind, ["complete_paused", "complete_unpaused"]),
      ),
    );
  const paused = ev.filter((e) => e.kind === "complete_paused");
  const n = paused.length;
  if (!n || ev.some((e) => e.key === `cunpause:${n}`)) return null;
  return { n, at: paused.find((e) => e.key === `cpause:${n}`)!.at };
}

/**
 * Complete pedido com a partida rolando: pausa (pausa de admin, os jogadores
 * não despausam) até o substituto entrar no servidor ou acabar o tempo.
 */
export async function pauseForComplete(
  db: AnyDb,
  matchId: string,
  run: RunMany,
  now = new Date(),
): Promise<boolean> {
  const [m] = await db
    .select({ state: schema.matches.serverState, sid: schema.matches.serverMatchId })
    .from(schema.matches)
    .where(eq(schema.matches.id, matchId))
    .limit(1);
  const g = (m?.state as ServerSnapshot | null)?.get5;
  if (!g || g.matchId !== m.sid || g.gamestate !== "live") return false;
  if (await openPause(db, matchId)) return true;
  const n = (
    await db
      .select({ id: schema.matchEvents.id })
      .from(schema.matchEvents)
      .where(and(eq(schema.matchEvents.matchId, matchId), eq(schema.matchEvents.kind, "complete_paused")))
  ).length;
  const added = await recordTimeline(db, matchId, [{ kind: "complete_paused", dedupeKey: `cpause:${n + 1}` }], now);
  if (added)
    await run([
      "css_forcepause",
      sayCommand("Complete pedido: partida pausada até o substituto entrar. Para seguir sem ele, os dois times digitam .unpause."),
    ]).catch(() => null);
  return true;
}

async function unpauseNow(db: AnyDb, matchId: string, n: number, why: string, run: RunMany, now: Date) {
  const added = await recordTimeline(
    db,
    matchId,
    [{ kind: "complete_unpaused", detail: why, dedupeKey: `cunpause:${n}` }],
    now,
  );
  if (added) await run(["css_forceunpause", sayCommand(`${why}: partida despausada.`)]).catch(() => null);
}

/**
 * A pausa do complete não tem tempo: acaba sozinha quando todos os
 * substitutos pedidos entram no servidor, ou quando os dois times digitam
 * .unpause (ninguém veio completar). Pedido do Gui (23/12).
 */
async function maybeUnpause(db: AnyDb, matchId: string, snapshot: ServerSnapshot, run: RunMany, now: Date) {
  const pause = await openPause(db, matchId);
  if (!pause) return;
  const pending = (await substitutionsOf(db, matchId)).filter(
    (s) => s.requestedAt && (!s.inPlayerId || snapshot.presence?.[s.inPlayerId]?.state !== "connected"),
  );
  if (!pending.length) await unpauseNow(db, matchId, pause.n, "Substituto no servidor", run, now);
}

/**
 * ".unpause" no chat durante a pausa do complete. O MatchZy só deixa admin
 * tirar essa pausa, então o site faz isso quando os dois times pedirem.
 */
export async function unpauseFromChat(
  db: AnyDb,
  serverMatchId: number,
  steamId64: string,
  run: RunMany,
  now = new Date(),
): Promise<string | null> {
  const [m] = await db
    .select({ id: schema.matches.id })
    .from(schema.matches)
    .where(eq(schema.matches.serverMatchId, serverMatchId))
    .limit(1);
  if (!m) return null;
  const pause = await openPause(db, m.id);
  if (!pause) return null;
  const [me] = await db
    .select({ team: schema.matchPlayers.team, playerId: schema.matchPlayers.playerId })
    .from(schema.matchPlayers)
    .innerJoin(schema.players, eq(schema.players.id, schema.matchPlayers.playerId))
    .where(and(eq(schema.matchPlayers.matchId, m.id), eq(schema.players.steamId64, steamId64)))
    .limit(1);
  if (!me) return null;
  await recordTimeline(
    db,
    m.id,
    [{ kind: "complete_unpause_vote", playerId: me.playerId, dedupeKey: `cup:${pause.n}:${me.team}` }],
    now,
  );
  const votes = await db
    .select({ key: schema.matchEvents.dedupeKey })
    .from(schema.matchEvents)
    .where(and(eq(schema.matchEvents.matchId, m.id), eq(schema.matchEvents.kind, "complete_unpause_vote")));
  const teams = new Set(votes.map((v) => v.key.split(":")).filter((k) => k[1] === String(pause.n)).map((k) => k[2]));
  if (teams.has("A") && teams.has("B")) {
    await unpauseNow(db, m.id, pause.n, "Os dois times pediram para seguir", run, now);
    return "despausado";
  }
  await run([sayCommand("Um time quer seguir sem o complete. Falta o outro time digitar .unpause.")]).catch(() => null);
  return "voto";
}

/**
 * ".complete" no chat do jogo (como na GC). Quem digitou precisa ser capitão
 * ou admin; vale para o time de quem digitou: abre a vaga de cada um do time
 * que não está no servidor e pausa a partida. Responde no chat do jogo.
 */
export async function completeFromChat(
  db: AnyDb,
  serverMatchId: number,
  steamId64: string,
  run: RunMany,
  now = new Date(),
): Promise<string> {
  const [m] = await db
    .select({
      id: schema.matches.id,
      captainA: schema.matches.captainA,
      captainB: schema.matches.captainB,
      state: schema.matches.serverState,
    })
    .from(schema.matches)
    .where(eq(schema.matches.serverMatchId, serverMatchId))
    .limit(1);
  if (!m) return "sem partida";
  const [who] = await db
    .select({ id: schema.players.id, role: schema.players.role })
    .from(schema.players)
    .where(eq(schema.players.steamId64, steamId64))
    .limit(1);
  const say = async (t: string) => {
    await run([sayCommand(t)]).catch(() => null);
    return t;
  };
  if (!who || !canRequestComplete(who, m)) return say("Só os capitães e os admins podem pedir .complete.");
  const roster = await db
    .select({ playerId: schema.matchPlayers.playerId, team: schema.matchPlayers.team, steamId: schema.players.steamId64 })
    .from(schema.matchPlayers)
    .innerJoin(schema.players, eq(schema.players.id, schema.matchPlayers.playerId))
    .where(eq(schema.matchPlayers.matchId, m.id));
  const team = roster.find((r) => r.playerId === who.id)?.team;
  if (!team) return say("Admin fora da partida: peça o complete pela página da partida no site.");
  const presence = (m.state as ServerSnapshot | null)?.presence ?? {};
  const absent = roster
    .filter((r) => r.team === team && r.steamId && presence[r.playerId]?.state !== "connected")
    .map((r) => r.playerId);
  const kicked = (await substitutionsOf(db, m.id))
    .filter((s) => s.team === team && !s.filledAt && !s.requestedAt)
    .map((s) => s.outPlayerId);
  const slots = [...absent, ...kicked];
  if (!slots.length) return say("Ninguém do seu time está fora do servidor: não há vaga para completar.");
  let opened = 0;
  for (const out of slots) if ((await requestCompleteTx(db, m.id, out, who, now)).ok) opened++;
  if (!opened) return say("Não deu para abrir o complete agora.");
  const paused = await pauseForComplete(db, m.id, run, now);
  return say(
    `${opened === 1 ? "Vaga aberta" : `${opened} vagas abertas`} para complete no site.${paused ? "" : " Quem entrar joga a partida valendo."}`,
  );
}

/** Pode pedir complete: capitão de qualquer time da partida ou admin. */
export function canRequestComplete(
  actor: { id: string; role: Role },
  m: { captainA: string | null; captainB: string | null },
): boolean {
  return hasRole(actor.role, "admin") || actor.id === m.captainA || actor.id === m.captainB;
}

async function liveMatch(tx: AnyDb, matchId: string) {
  const [row] = await tx
    .select({ match: schema.matches, lobbyStatus: schema.lobbies.status })
    .from(schema.matches)
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
    .where(eq(schema.matches.id, matchId))
    .for("update", { of: schema.matches })
    .limit(1);
  if (!row || row.lobbyStatus !== "live" || !row.match.releasedAt || row.match.finishedAt) return null;
  return row.match;
}

/**
 * Capitão ou admin pede complete para a vaga de `outPlayerId`: alguém que
 * saiu por não entrar a tempo ou que não está conectado agora. Quem está no
 * servidor não pode ser trocado (evita tirar quem está jogando).
 */
export async function requestCompleteTx(
  db: AnyDb,
  matchId: string,
  outPlayerId: string,
  actor: { id: string; role: Role },
  now = new Date(),
): Promise<Fail | { ok: true }> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const m = await liveMatch(tx, matchId);
    if (!m) return { ok: false, error: "A partida não está em andamento." };
    if (!canRequestComplete(actor, m)) return { ok: false, error: "Só os capitães e os admins pedem complete." };

    const [open] = await tx
      .select()
      .from(sub)
      .where(and(eq(sub.matchId, matchId), eq(sub.outPlayerId, outPlayerId)))
      .limit(1);
    if (open?.filledAt) return { ok: false, error: "Essa vaga já foi completada." };
    if (open?.requestedAt) return { ok: true };
    if (open) {
      await tx.update(sub).set({ requestedBy: actor.id, requestedAt: now }).where(eq(sub.id, open.id));
    } else {
      const [mp] = await tx
        .select({ team: schema.matchPlayers.team, steamId: schema.players.steamId64 })
        .from(schema.matchPlayers)
        .innerJoin(schema.players, eq(schema.players.id, schema.matchPlayers.playerId))
        .where(and(eq(schema.matchPlayers.matchId, matchId), eq(schema.matchPlayers.playerId, outPlayerId)))
        .limit(1);
      if (!mp) return { ok: false, error: "Jogador não está na partida." };
      if (!mp.steamId) return { ok: false, error: "Jogador de teste não precisa de complete." };
      const state = (m.serverState as ServerSnapshot | null)?.presence?.[outPlayerId]?.state;
      if (state === "connected") return { ok: false, error: "Esse jogador está no servidor agora." };
      await tx.insert(sub).values({ matchId, team: mp.team, outPlayerId, requestedBy: actor.id, requestedAt: now });
    }
    await recordTimeline(
      tx,
      matchId,
      [{ kind: "complete_requested", playerId: outPlayerId, dedupeKey: `creq:${outPlayerId}` }],
      now,
    );
    await tx.insert(schema.auditLog).values({
      actorId: actor.id,
      action: "match.complete_requested",
      entity: "matches",
      entityId: matchId,
      data: { outPlayerId },
    });
    // A fila do lobby fica sabendo primeiro (quem estiver no site também vê o botão).
    const queue = await tx
      .select({ id: schema.lobbyPlayers.playerId })
      .from(schema.lobbyPlayers)
      .where(and(eq(schema.lobbyPlayers.lobbyId, m.lobbyId), eq(schema.lobbyPlayers.waitlist, true)));
    await notifyManyTx(tx, queue.map((q) => q.id), completeCallText(matchId));
    return { ok: true };
  });
}

/**
 * Quem clicar primeiro em Completar entra no time da vaga. Precisa ter
 * SteamID, não estar nesta partida nem em outra em andamento. O servidor
 * recebe o jogador novo (matchzy_addplayer) e tira quem saiu
 * (matchzy_removeplayer, que também o expulsa se estiver lá dentro).
 */
export async function fillCompleteTx(
  db: AnyDb,
  substitutionId: string,
  player: { id: string; nickname: string; steamId64: string | null; isTest: boolean },
  run: RunMany | null,
  now = new Date(),
): Promise<Fail | { ok: true; matchId: string }> {
  if (!player.steamId64 || player.isTest)
    return { ok: false, error: "Cadastre seu SteamID64 no perfil para completar." };
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const [s] = await tx.select().from(sub).where(eq(sub.id, substitutionId)).for("update").limit(1);
    if (!s) return { ok: false, error: "Vaga não encontrada." };
    const m = await liveMatch(tx, s.matchId);
    if (!m) return { ok: false, error: "A partida não está mais em andamento." };
    if (s.filledAt) return { ok: false, error: "Alguém completou antes de você." };
    if (!s.requestedAt) return { ok: false, error: "O capitão ainda não pediu complete para essa vaga." };

    const inThis = await tx
      .select({ id: schema.matchPlayers.playerId })
      .from(schema.matchPlayers)
      .where(and(eq(schema.matchPlayers.matchId, s.matchId), eq(schema.matchPlayers.playerId, player.id)))
      .limit(1);
    if (inThis.length) return { ok: false, error: "Você já está nesta partida." };
    const wasOut = await tx
      .select({ id: sub.id })
      .from(sub)
      .where(and(eq(sub.matchId, s.matchId), eq(sub.outPlayerId, player.id)))
      .limit(1);
    if (wasOut.length) return { ok: false, error: "Quem saiu desta partida não volta nela." };
    const busy = await tx
      .select({ id: schema.matches.id })
      .from(schema.matchPlayers)
      .innerJoin(schema.matches, eq(schema.matches.id, schema.matchPlayers.matchId))
      .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
      .where(
        and(
          eq(schema.matchPlayers.playerId, player.id),
          inArray(schema.lobbies.status, ["balancing", "veto", "live"]),
          isNull(schema.matches.finishedAt),
        ),
      )
      .limit(1);
    if (busy.length) return { ok: false, error: "Você está em outra partida em andamento." };

    const [me] = await tx
      .select({ mu: schema.players.ratingMu, sigma: schema.players.ratingSigma, status: schema.players.status })
      .from(schema.players)
      .where(eq(schema.players.id, player.id))
      .limit(1);
    if (!me || me.status !== "active") return { ok: false, error: "Conta desativada." };

    const [outRow] = await tx
      .select({ steamId: schema.players.steamId64 })
      .from(schema.players)
      .where(eq(schema.players.id, s.outPlayerId))
      .limit(1);

    // Servidor primeiro: se ele recusar (intervalo), nada muda no site.
    if (run) {
      const cmds = [`matchzy_addplayer ${player.steamId64} ${team1or2(s.team)} "${cleanNick(player.nickname)}"`];
      if (outRow?.steamId) cmds.push(`matchzy_removeplayer ${outRow.steamId}`);
      const [added] = await run(cmds);
      if (halftime(added)) return { ok: false, error: "O servidor está no intervalo. Tente de novo no próximo round." };
    }

    // Quem saiu ainda está na partida (complete antes dos 10 min): sai agora.
    await removeFromMatchTx(tx, m, s.outPlayerId, s.team);
    await tx.insert(schema.matchPlayers).values({
      matchId: s.matchId,
      playerId: player.id,
      team: s.team,
      muBefore: me.mu,
      sigmaBefore: me.sigma,
    });
    // Entra no lobby (sai da fila, se estava nela) já confirmado.
    await tx
      .insert(schema.lobbyPlayers)
      .values({ lobbyId: m.lobbyId, playerId: player.id, waitlist: false, checkedInAt: now })
      .onConflictDoUpdate({
        target: [schema.lobbyPlayers.lobbyId, schema.lobbyPlayers.playerId],
        set: { waitlist: false, checkedInAt: now },
      });
    await tx.update(sub).set({ inPlayerId: player.id, filledAt: now }).where(eq(sub.id, s.id));
    await recordTimeline(
      tx,
      s.matchId,
      [{ kind: "player_completed", playerId: player.id, dedupeKey: `complete:${s.id}` }],
      now,
    );
    await tx.insert(schema.auditLog).values({
      actorId: player.id,
      action: "match.completed",
      entity: "matches",
      entityId: s.matchId,
      data: { substitutionId: s.id, outPlayerId: s.outPlayerId, team: s.team },
    });
    return { ok: true, matchId: s.matchId };
  });
}

/** Vagas da partida para a página (abertas e já completadas). */
export async function substitutionsOf(db: AnyDb, matchId: string) {
  return db
    .select({
      id: sub.id,
      team: sub.team,
      outPlayerId: sub.outPlayerId,
      outNick: schema.players.nickname,
      inPlayerId: sub.inPlayerId,
      requestedAt: sub.requestedAt,
      filledAt: sub.filledAt,
    })
    .from(sub)
    .innerJoin(schema.players, eq(schema.players.id, sub.outPlayerId))
    .where(eq(sub.matchId, matchId))
    .orderBy(sub.createdAt);
}
