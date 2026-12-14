/** Veto no banco: uma jogada por vez, com o lobby travado (FOR UPDATE). */
import { and, asc, eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { lockLobby, tryLockLobby, type AnyDb } from "./lobby-db";
import { randomInt as cryptoRandomInt } from "node:crypto";
import {
  applyMove,
  drawMaps,
  randomMove,
  turnDeadline,
  validTurnSeconds,
  vetoState,
  type Move,
  type Team,
} from "./veto";

type Result = { ok: true; done?: boolean } | { ok: false; error: string };
type Match = typeof schema.matches.$inferSelect;
type RandomInt = (max: number) => number;

export async function poolIds(tx: AnyDb): Promise<string[]> {
  const rows = await tx
    .select({ id: schema.maps.id })
    .from(schema.maps)
    .where(eq(schema.maps.inPool, true))
    .orderBy(asc(schema.maps.name));
  return rows.map((r) => r.id);
}

export async function loadVeto(tx: AnyDb, matchId: string) {
  const va = schema.vetoActions;
  return tx
    .select({
      step: va.step,
      team: va.team,
      kind: va.kind,
      mapId: va.mapId,
      side: va.side,
    })
    .from(va)
    .where(eq(va.matchId, matchId));
}

/** Grava os mapas da partida e põe o lobby em jogo (fim do veto ou sorteio). */
async function finishVeto(
  tx: AnyDb,
  lobbyId: string,
  matchId: string,
  maps: ReturnType<typeof vetoState>["maps"],
  now: Date,
) {
  await tx
    .insert(schema.matchMaps)
    .values(maps.map((m) => ({ matchId, ...m })));
  await tx
    .update(schema.matches)
    .set({ startedAt: now, vetoTurnStartedAt: null })
    .where(eq(schema.matches.id, matchId));
  await tx
    .update(schema.lobbies)
    .set({ status: "live" })
    .where(eq(schema.lobbies.id, lobbyId));
}

/**
 * Timer do veto (chamar com o lobby travado e em "veto"): enquanto a vez
 * atual estiver vencida, o sistema faz uma jogada aleatória pelo time da vez
 * (actor_id nulo). A vez seguinte começa no fim da anterior, então quem
 * abrir a página depois de muito tempo vê o veto inteiro resolvido.
 * Devolve quantas jogadas automáticas fez e se o veto terminou.
 */
export async function syncVetoTimerTx(
  tx: AnyDb,
  lobbyId: string,
  match: Match,
  now = new Date(),
  randomInt: RandomInt = cryptoRandomInt,
): Promise<{ auto: number; done: boolean }> {
  if (!match.vetoStarts) return { auto: 0, done: false };
  const pool = await poolIds(tx);
  let started = match.vetoTurnStartedAt;
  let auto = 0;
  for (;;) {
    const state = vetoState(
      match.format,
      match.vetoStarts,
      pool,
      await loadVeto(tx, match.id),
    );
    if (state.done) {
      await finishVeto(tx, lobbyId, match.id, state.maps, now);
      await tx.insert(schema.auditLog).values({
        actorId: null,
        action: "match.veto_done",
        entity: "lobbies",
        entityId: lobbyId,
        data: { byTimer: true },
      });
      return { auto, done: true };
    }
    const deadline = turnDeadline(
      started,
      match.vetoTurnSeconds,
      state.next!.index,
    );
    if (!deadline || now < deadline) break;
    const r = applyMove(state, state.next!.team, randomMove(state, randomInt));
    if (!r.ok) break; // não deveria acontecer: a jogada aleatória é sempre válida
    await tx
      .insert(schema.vetoActions)
      .values({ matchId: match.id, ...r.action, actorId: null });
    started = deadline;
    auto++;
  }
  if (auto) {
    await tx
      .update(schema.matches)
      .set({ vetoTurnStartedAt: started })
      .where(eq(schema.matches.id, match.id));
  }
  return { auto, done: false };
}

async function matchOfLobby(tx: AnyDb, lobbyId: string) {
  const [match] = await tx
    .select()
    .from(schema.matches)
    .where(eq(schema.matches.lobbyId, lobbyId))
    .limit(1);
  return match ?? null;
}

/**
 * Aplica o timer numa transação própria (ao abrir a página do lobby).
 * Fora do veto não abre transação; com outra ação segurando o lobby, não
 * espera (a jogada que está com a trava já aplica o timer).
 */
export async function refreshVetoTx(
  db: AnyDb,
  lobbyId: string,
  now = new Date(),
  randomInt: RandomInt = cryptoRandomInt,
): Promise<{ auto: number; done: boolean }> {
  const [current] = await db
    .select({ status: schema.lobbies.status })
    .from(schema.lobbies)
    .where(eq(schema.lobbies.id, lobbyId))
    .limit(1);
  if (current?.status !== "veto") return { auto: 0, done: false };
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await tryLockLobby(tx, lobbyId);
    if (!lobby || lobby === "busy" || lobby.status !== "veto") return { auto: 0, done: false };
    const match = await matchOfLobby(tx, lobbyId);
    if (!match) return { auto: 0, done: false };
    return syncVetoTimerTx(tx, lobbyId, match, now, randomInt);
  });
}

/**
 * Jogada do veto. O capitão joga pelo próprio time; organizador/admin
 * (`canOverride`) pode jogar pelo time da vez, para quando o capitão sumiu.
 * Antes, aplica o timer: se a vez já tinha vencido, a jogada não vale.
 */
export async function vetoMoveTx(
  db: AnyDb,
  lobbyId: string,
  actor: { id: string; canOverride: boolean },
  move: Move,
  now = new Date(),
  randomInt: RandomInt = cryptoRandomInt,
): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "veto")
      return { ok: false, error: "O veto não está aberto." };
    const match = await matchOfLobby(tx, lobbyId);
    if (!match?.vetoStarts)
      return { ok: false, error: "Partida não encontrada." };

    const timer = await syncVetoTimerTx(tx, lobbyId, match, now, randomInt);
    if (timer.done)
      return { ok: false, error: "O tempo acabou e o veto terminou sozinho." };
    if (timer.auto)
      return {
        ok: false,
        error: "O tempo da vez acabou e o sistema jogou sozinho.",
      };

    const pool = await poolIds(tx);
    const state = vetoState(
      match.format,
      match.vetoStarts,
      pool,
      await loadVeto(tx, match.id),
    );
    let team: Team | null =
      match.captainA === actor.id
        ? "A"
        : match.captainB === actor.id
          ? "B"
          : null;
    if (actor.canOverride && state.next && team !== state.next.team) {
      // Organizador/admin que está jogando a partida não age pelo time
      // adversário (RH-BL-8): só pelo próprio time, quando o capitão sumiu.
      const [mine] = await tx
        .select({ team: schema.matchPlayers.team })
        .from(schema.matchPlayers)
        .where(
          and(
            eq(schema.matchPlayers.matchId, match.id),
            eq(schema.matchPlayers.playerId, actor.id),
          ),
        )
        .limit(1);
      if (mine && mine.team !== state.next.team)
        return {
          ok: false,
          error:
            "Você joga no outro time: a vez é do capitão adversário (ou de um organizador que não está na partida).",
        };
      team = state.next.team;
    }
    if (!team) return { ok: false, error: "Só os capitães fazem o veto." };

    const r = applyMove(state, team, move);
    if (!r.ok) return r;
    await tx
      .insert(schema.vetoActions)
      .values({ matchId: match.id, ...r.action, actorId: actor.id });

    const after = vetoState(
      match.format,
      match.vetoStarts,
      pool,
      await loadVeto(tx, match.id),
    );
    if (!after.done) {
      // Próxima vez começa agora.
      await tx
        .update(schema.matches)
        .set({ vetoTurnStartedAt: now })
        .where(eq(schema.matches.id, match.id));
      return { ok: true };
    }
    await finishVeto(tx, lobbyId, match.id, after.maps, now);
    return { ok: true, done: true };
  });
}

/**
 * Organizador muda o timer (0 = desligado). A vez atual recomeça do zero
 * com o tempo novo.
 */
export async function setVetoTimerTx(
  db: AnyDb,
  lobbyId: string,
  seconds: number,
  now = new Date(),
): Promise<Result> {
  if (!validTurnSeconds(seconds))
    return { ok: false, error: "Tempo inválido." };
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "veto")
      return { ok: false, error: "O veto não está aberto." };
    const match = await matchOfLobby(tx, lobbyId);
    if (!match) return { ok: false, error: "Partida não encontrada." };
    // Vez que já tinha vencido é resolvida antes, com o tempo antigo.
    const timer = await syncVetoTimerTx(tx, lobbyId, match, now);
    if (timer.done) return { ok: false, error: "O veto já terminou." };
    await tx
      .update(schema.matches)
      .set({ vetoTurnSeconds: seconds, vetoTurnStartedAt: now })
      .where(eq(schema.matches.id, match.id));
    return { ok: true };
  });
}

/** Recomeça o veto do zero (só enquanto ele está aberto). */
export async function resetVetoTx(
  db: AnyDb,
  lobbyId: string,
  now = new Date(),
): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "veto")
      return { ok: false, error: "O veto não está aberto." };
    const [match] = await tx
      .select({ id: schema.matches.id })
      .from(schema.matches)
      .where(eq(schema.matches.lobbyId, lobbyId))
      .limit(1);
    if (!match) return { ok: false, error: "Partida não encontrada." };
    await tx
      .delete(schema.vetoActions)
      .where(eq(schema.vetoActions.matchId, match.id));
    await tx
      .update(schema.matches)
      .set({ vetoTurnStartedAt: now })
      .where(eq(schema.matches.id, match.id));
    return { ok: true };
  });
}

/**
 * Sorteio no lugar do veto: só antes da primeira jogada do veto.
 * Usa crypto.randomInt (sorteio justo, não dá para prever).
 */
export async function drawMapsTx(
  db: AnyDb,
  lobbyId: string,
  randomInt: (max: number) => number = cryptoRandomInt,
): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "veto")
      return { ok: false, error: "O veto não está aberto." };
    const [match] = await tx
      .select()
      .from(schema.matches)
      .where(eq(schema.matches.lobbyId, lobbyId))
      .limit(1);
    if (!match) return { ok: false, error: "Partida não encontrada." };
    if ((await loadVeto(tx, match.id)).length)
      return {
        ok: false,
        error: "O veto já começou. Recomece o veto para sortear.",
      };
    // Sem aplicar o timer antes: sortear antes da 1ª jogada sempre vale.
    const maps = drawMaps(await poolIds(tx), match.format, randomInt);
    await finishVeto(tx, lobbyId, match.id, maps, new Date());
    return { ok: true, done: true };
  });
}
