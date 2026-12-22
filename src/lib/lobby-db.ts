/**
 * Operações de lobby no banco. Recebem a transação, então rodam iguais no
 * app (postgres-js) e nos testes (PGlite).
 */
import { and, asc, eq, gt, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import { checkinDueAt, checkinIsOpen } from "./discipline";
import { afterLeave, placeJoin, rosterIsEditable } from "./lobby";
import { checkinText, lobbyCancelledText, promotedText } from "./notifications";
import { lobbyPlayerIds, notifyManyTx, notifyTx } from "./notifications-db";
import { getSettings, recordFaltaTx } from "./penalties-db";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyDb = PgDatabase<PgQueryResultHKT, typeof schema, any>;
type Lobby = typeof schema.lobbies.$inferSelect;

/** Trava o lobby (FOR UPDATE): entradas e saídas simultâneas ficam em fila. */
export async function lockLobby(tx: AnyDb, lobbyId: string): Promise<Lobby | null> {
  const [lobby] = await tx.select().from(schema.lobbies).where(eq(schema.lobbies.id, lobbyId)).for("update").limit(1);
  return lobby ?? null;
}

/**
 * Igual a lockLobby, mas não espera: se outra transação já está com o lobby,
 * devolve "busy". Usado ao abrir a página, que não pode fazer fila atrás das
 * ações (a ação que está com a trava já aplica os prazos por conta própria).
 */
export async function tryLockLobby(tx: AnyDb, lobbyId: string): Promise<Lobby | "busy" | null> {
  const [lobby] = await tx
    .select()
    .from(schema.lobbies)
    .where(eq(schema.lobbies.id, lobbyId))
    .for("update", { skipLocked: true })
    .limit(1);
  if (lobby) return lobby;
  const [exists] = await tx.select({ id: schema.lobbies.id }).from(schema.lobbies).where(eq(schema.lobbies.id, lobbyId)).limit(1);
  return exists ? "busy" : null;
}

/** Ação que pega a trava do lobby desiste em vez de ficar presa até o timeout do banco. */
async function lockTimeout(tx: AnyDb) {
  await tx.execute(sql`set local lock_timeout = '5s'`);
}

async function confirmedCount(tx: AnyDb, lobbyId: string) {
  const lp = schema.lobbyPlayers;
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(lp)
    .where(and(eq(lp.lobbyId, lobbyId), eq(lp.waitlist, false)));
  return Number(row?.n ?? 0);
}

/** Coloca o jogador no lobby (vaga ou fila) e atualiza o status. false se já estava. */
export async function addToLobby(tx: AnyDb, lobby: Lobby, playerId: string): Promise<boolean> {
  const confirmed = await confirmedCount(tx, lobby.id);
  const placed = placeJoin(confirmed, lobby.maxPlayers);
  const inserted = await tx
    .insert(schema.lobbyPlayers)
    .values({ lobbyId: lobby.id, playerId, waitlist: placed.waitlist })
    .onConflictDoNothing()
    .returning({ playerId: schema.lobbyPlayers.playerId });
  if (!inserted.length) return false;
  if (placed.status !== lobby.status) {
    await tx.update(schema.lobbies).set({ status: placed.status }).where(eq(schema.lobbies.id, lobby.id));
  }
  return true;
}

/** Tira alguém do lobby e, se abriu vaga, sobe o primeiro da fila. */
export async function removeFromLobby(tx: AnyDb, lobby: Lobby, playerId: string): Promise<boolean> {
  const lp = schema.lobbyPlayers;
  const confirmedBefore = await confirmedCount(tx, lobby.id);
  const [removed] = await tx
    .delete(lp)
    .where(and(eq(lp.lobbyId, lobby.id), eq(lp.playerId, playerId)))
    .returning({ waitlist: lp.waitlist });
  if (!removed) return false;
  const queue = await tx
    .select({ playerId: lp.playerId })
    .from(lp)
    .where(and(eq(lp.lobbyId, lobby.id), eq(lp.waitlist, true)))
    .orderBy(asc(lp.joinedAt));
  const next = afterLeave(!removed.waitlist, confirmedBefore, queue.map((q) => q.playerId), lobby.maxPlayers);
  if (next.promote) {
    await tx.update(lp).set({ waitlist: false }).where(and(eq(lp.lobbyId, lobby.id), eq(lp.playerId, next.promote)));
    await notifyManyTx(tx, [next.promote], promotedText(lobby.id));
  }
  if (next.status !== lobby.status) {
    await tx.update(schema.lobbies).set({ status: next.status }).where(eq(schema.lobbies.id, lobby.id));
  }
  return true;
}

/** Entrar: trava, confere se ainda dá para mexer na lista e entra. */
export async function joinLobbyTx(db: AnyDb, lobbyId: string, playerId: string, now = new Date()): Promise<boolean> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (!lobby || !rosterIsEditable(lobby.status)) return false;
    const ok = await addToLobby(tx, lobby, playerId);
    if (ok) await syncCheckinTx(tx, lobbyId, now);
    return ok;
  });
}

/** Sair (ou ser tirado): mesma trava e mesma regra de promoção da fila. */
export async function leaveLobbyTx(db: AnyDb, lobbyId: string, playerId: string, now = new Date()): Promise<boolean> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (!lobby || !rosterIsEditable(lobby.status)) return false;
    const ok = await removeFromLobby(tx, lobby, playerId);
    if (ok) await syncCheckinTx(tx, lobbyId, now);
    return ok;
  });
}

// ---------- Check-in de presença ----------

/** Lobby mais velho que isso (horário marcado ou criação) não segura o check-in de ninguém. */
const BLOCKER_MAX_AGE_MS = 5 * 60 * 60_000;

/**
 * Tem outra partida rolando antes deste lobby? Enquanto tiver, o check-in
 * deste lobby fica pausado: ninguém corre prazo nem perde pontos (pedido do
 * Gui, 17/12: o lobby das 19h atrasou e o das 20h tirou ponto de quem ainda
 * estava jogando). Conta como "rolando" outro lobby em times/veto/jogo, ou
 * outro lobby lotado ainda no check-in que foi marcado (ou criado) antes deste.
 * Lobby esquecido há mais de 5 h não conta, para não pausar para sempre.
 */
export async function checkinBlocker(
  db: AnyDb,
  lobby: Pick<Lobby, "id" | "scheduledAt" | "createdAt">,
  now = new Date(),
): Promise<{ id: string } | null> {
  const l = schema.lobbies;
  const key = sql`coalesce(${l.scheduledAt}, ${l.createdAt})`;
  // Datas como texto: comparadas com uma expressão (coalesce), o postgres-js
  // não sabe converter Date (o PGlite sabe, por isso os testes não pegavam).
  const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`;
  const mine = ts(lobby.scheduledAt ?? lobby.createdAt);
  const [row] = await db
    .select({ id: l.id })
    .from(l)
    .where(
      and(
        ne(l.id, lobby.id),
        gt(key, ts(new Date(now.getTime() - BLOCKER_MAX_AGE_MS))),
        or(
          inArray(l.status, ["balancing", "veto", "live"]),
          and(eq(l.status, "full"), lt(key, mine)),
        ),
      ),
    )
    .orderBy(asc(key))
    .limit(1);
  return row ?? null;
}

/**
 * Acerta o check-in do lobby (chamar com o lobby travado):
 * 1. Lobby não lotado: ninguém corre prazo (quem já confirmou continua confirmado).
 * 2. Quem estourou o prazo sem confirmar sai do lobby, o primeiro da fila sobe
 *    e a falta (no-show) tira pontos do comprometimento (menos em treino e no
 *    "Bora mais uma", em que a pessoa entra sem ter clicado).
 * 3. Ainda lotado: quem ainda não tem prazo ganha um. Jogador de
 *    teste confirma sozinho.
 * Com outra partida rolando (checkinBlocker), o check-in fica pausado: os
 * prazos de quem não confirmou são zerados e ninguém sai. Quando a outra
 * partida acaba, todo mundo que falta ganha um prazo novo e inteiro.
 * Devolve quem foi tirado por no-show.
 */
export async function syncCheckinTx(tx: AnyDb, lobbyId: string, now = new Date()): Promise<string[]> {
  const lp = schema.lobbyPlayers;
  const [lobby] = await tx.select().from(schema.lobbies).where(eq(schema.lobbies.id, lobbyId)).limit(1);
  if (!lobby || !rosterIsEditable(lobby.status)) return [];
  if (lobby.status !== "full") {
    await tx
      .update(lp)
      .set({ checkinDueAt: null })
      .where(and(eq(lp.lobbyId, lobbyId), isNull(lp.checkedInAt)));
    return [];
  }
  const settings = await getSettings(tx);
  if (!checkinIsOpen(now, lobby.scheduledAt, settings)) return [];
  if (await checkinBlocker(tx, lobby, now)) {
    await tx
      .update(lp)
      .set({ checkinDueAt: null })
      .where(and(eq(lp.lobbyId, lobbyId), isNull(lp.checkedInAt)));
    return [];
  }

  // Todos que estouraram o prazo saem de uma vez (mesmo que o lobby deixe de lotar no meio).
  const late = await tx
    .select({ playerId: lp.playerId })
    .from(lp)
    .where(and(eq(lp.lobbyId, lobbyId), eq(lp.waitlist, false), isNull(lp.checkedInAt), lt(lp.checkinDueAt, now)))
    .orderBy(asc(lp.joinedAt));
  for (const { playerId } of late) {
    const current = (await lockLobby(tx, lobbyId))!;
    await removeFromLobby(tx, current, playerId);
    await tx.insert(schema.auditLog).values({
      actorId: null,
      action: "lobby.checkin_missed",
      entity: "lobbies",
      entityId: lobbyId,
      data: { playerId },
    });
    // Treino e "Bora mais uma": quem não confirmou sai do lobby, mas não leva falta.
    if (!lobby.practice && !lobby.rematchOf)
      await recordFaltaTx(tx, { playerId, reason: "no_show", lobbyId, actorId: null, now });
  }
  const removed = late.map((l) => l.playerId);

  const [after] = await tx.select({ status: schema.lobbies.status }).from(schema.lobbies).where(eq(schema.lobbies.id, lobbyId));
  if (after?.status !== "full") {
    await tx
      .update(lp)
      .set({ checkinDueAt: null })
      .where(and(eq(lp.lobbyId, lobbyId), isNull(lp.checkedInAt)));
    return removed;
  }
  // Jogadores de teste confirmam sozinhos (para o Gui testar sem 10 pessoas).
  const testIds = tx.select({ id: schema.players.id }).from(schema.players).where(eq(schema.players.isTest, true));
  await tx
    .update(lp)
    .set({ checkedInAt: now })
    .where(and(eq(lp.lobbyId, lobbyId), eq(lp.waitlist, false), isNull(lp.checkedInAt), inArray(lp.playerId, testIds)));
  // Quem subiu da fila (ou entrou agora) ganha prazo próprio, e um aviso no sininho.
  const started = await tx
    .update(lp)
    .set({ checkinDueAt: checkinDueAt(now, lobby.scheduledAt, settings) })
    .where(and(eq(lp.lobbyId, lobbyId), eq(lp.waitlist, false), isNull(lp.checkedInAt), isNull(lp.checkinDueAt)))
    .returning({ playerId: lp.playerId, dueAt: lp.checkinDueAt });
  await notifyTx(
    tx,
    started.map((r) => ({ playerId: r.playerId, ...checkinText(lobbyId, r.dueAt!, !!lobby.rematchOf) })),
  );
  return removed;
}

/**
 * Leitura rápida, sem trava: tem algo para o check-in aplicar agora?
 * (prazo vencido, ou alguém sem prazo com o check-in já aberto)
 */
export async function checkinNeedsSync(db: AnyDb, lobbyId: string, now = new Date()): Promise<boolean> {
  const [lobby] = await db
    .select({
      id: schema.lobbies.id,
      status: schema.lobbies.status,
      scheduledAt: schema.lobbies.scheduledAt,
      createdAt: schema.lobbies.createdAt,
    })
    .from(schema.lobbies)
    .where(eq(schema.lobbies.id, lobbyId))
    .limit(1);
  if (lobby?.status !== "full") return false;
  const lp = schema.lobbyPlayers;
  const pending = await db
    .select({ dueAt: lp.checkinDueAt })
    .from(lp)
    .where(
      and(
        eq(lp.lobbyId, lobbyId),
        eq(lp.waitlist, false),
        isNull(lp.checkedInAt),
        or(isNull(lp.checkinDueAt), lt(lp.checkinDueAt, now)),
      ),
    );
  if (pending.some((p) => p.dueAt)) return true;
  if (!pending.length) return false;
  if (!checkinIsOpen(now, lobby.scheduledAt, await getSettings(db))) return false;
  // Pausado por outra partida e ninguém com prazo: nada a fazer.
  return !(await checkinBlocker(db, lobby, now));
}

/**
 * Atualiza o check-in numa transação própria. Não espera a trava: se outra
 * ação está mexendo no lobby, ela mesma aplica os prazos.
 */
export async function refreshCheckinTx(db: AnyDb, lobbyId: string, now = new Date()): Promise<string[]> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await tryLockLobby(tx, lobbyId);
    if (!lobby || lobby === "busy" || lobby.status !== "full") return [];
    return syncCheckinTx(tx, lobbyId, now);
  });
}

/**
 * Ao abrir a página do lobby: só abre transação de escrita quando há prazo
 * para aplicar. Antes, toda renderização (10 jogadores x cada check-in)
 * fazia fila na trava do lobby e estourava o timeout do banco (RH-BL-1).
 */
export async function refreshCheckinIfDue(db: AnyDb, lobbyId: string, now = new Date()): Promise<string[]> {
  if (!(await checkinNeedsSync(db, lobbyId, now))) return [];
  return refreshCheckinTx(db, lobbyId, now);
}

type CheckinResult = { ok: true } | { ok: false; error: string };

/**
 * "Estou pronto": confirma presença. `actorId` é quem clicou: o próprio
 * jogador ou o organizador confirmando por ele. Fica no audit_log na mesma
 * transação. Clicar de novo depois de confirmado não dá erro.
 */
export async function checkInTx(
  db: AnyDb,
  lobbyId: string,
  playerId: string,
  now = new Date(),
  actorId: string = playerId,
): Promise<CheckinResult> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    await lockTimeout(tx);
    const lobby = await lockLobby(tx, lobbyId);
    if (!lobby) return { ok: false, error: "Lobby não encontrado." };
    if (lobby.status !== "full") return { ok: false, error: "O check-in só vale com o lobby lotado." };
    // Antes de confirmar, aplica prazos vencidos (quem perdeu o prazo não volta confirmando).
    await syncCheckinTx(tx, lobbyId, now);
    const lp = schema.lobbyPlayers;
    const [row] = await tx
      .select({ waitlist: lp.waitlist, checkedInAt: lp.checkedInAt })
      .from(lp)
      .where(and(eq(lp.lobbyId, lobbyId), eq(lp.playerId, playerId)))
      .limit(1);
    const self = actorId === playerId;
    if (!row)
      return {
        ok: false,
        error: self
          ? "Você não está mais no lobby. Se o prazo do check-in acabou, sua vaga foi para o próximo da fila."
          : "Esse jogador não está mais no lobby.",
      };
    if (row.waitlist) return { ok: false, error: self ? "Você está na fila de espera, não precisa confirmar ainda." : "Esse jogador está na fila de espera." };
    if (row.checkedInAt) return { ok: true };
    const [after] = await tx.select({ status: schema.lobbies.status }).from(schema.lobbies).where(eq(schema.lobbies.id, lobbyId));
    if (after?.status !== "full") return { ok: false, error: "O check-in só vale com o lobby lotado." };
    await tx
      .update(lp)
      .set({ checkedInAt: now })
      .where(and(eq(lp.lobbyId, lobbyId), eq(lp.playerId, playerId), eq(lp.waitlist, false), isNull(lp.checkedInAt)));
    await tx.insert(schema.auditLog).values({
      actorId,
      action: self ? "lobby.checkin" : "lobby.checkin_by_organizer",
      entity: "lobbies",
      entityId: lobbyId,
      data: { playerId },
    });
    return { ok: true };
  });
}

export type CheckinAllResult = { ok: true; confirmed: string[] } | { ok: false; error: string };

/**
 * "Confirmar todos" (RH-BL-3): o organizador confirma de uma vez quem ainda
 * não fez check-in. Uma transação só (em vez de 5 a 7 cliques seguidos, que
 * faziam fila na trava do lobby). Quem já confirmou não muda. Grava no
 * audit_log quem confirmou e quais jogadores, na mesma transação.
 */
export async function checkInAllTx(
  db: AnyDb,
  lobbyId: string,
  actorId: string,
  now = new Date(),
): Promise<CheckinAllResult> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    await lockTimeout(tx);
    const lobby = await lockLobby(tx, lobbyId);
    if (!lobby) return { ok: false, error: "Lobby não encontrado." };
    if (lobby.status !== "full") return { ok: false, error: "O check-in só vale com o lobby lotado." };
    // Prazos vencidos primeiro: quem já perdeu o prazo saiu e não volta confirmado.
    await syncCheckinTx(tx, lobbyId, now);
    const [after] = await tx.select({ status: schema.lobbies.status }).from(schema.lobbies).where(eq(schema.lobbies.id, lobbyId));
    if (after?.status !== "full") return { ok: false, error: "Alguém perdeu o prazo e o lobby não está mais lotado." };
    const lp = schema.lobbyPlayers;
    const rows = await tx
      .update(lp)
      .set({ checkedInAt: now })
      .where(and(eq(lp.lobbyId, lobbyId), eq(lp.waitlist, false), isNull(lp.checkedInAt)))
      .returning({ playerId: lp.playerId });
    const confirmed = rows.map((r) => r.playerId);
    if (!confirmed.length) return { ok: false, error: "Todo mundo já confirmou." };
    await tx.insert(schema.auditLog).values({
      actorId,
      action: "lobby.checkin_all_by_organizer",
      entity: "lobbies",
      entityId: lobbyId,
      data: { playerIds: confirmed },
    });
    return { ok: true, confirmed };
  });
}

/**
 * Cancela o lobby numa transação só: status, partida e avisos (RH-BL-5).
 * Se os times já tinham sido montados, a partida fica encerrada sem vencedor
 * (anulada): não conta em ranking, stats, comprometimento nem histórico, e
 * não fica "em andamento" para sempre. Devolve false se não havia o que cancelar.
 */
export async function cancelLobbyTx(db: AnyDb, lobbyId: string, actorId: string, now = new Date()): Promise<boolean> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    await lockTimeout(tx);
    const lobby = await lockLobby(tx, lobbyId);
    if (!lobby || lobby.status === "finished" || lobby.status === "cancelled") return false;
    await tx.update(schema.lobbies).set({ status: "cancelled" }).where(eq(schema.lobbies.id, lobbyId));
    const voided = await tx
      .update(schema.matches)
      .set({ finishedAt: now, winner: null, liveMap: null, liveRound: null, liveScoreA: null, liveScoreB: null })
      .where(and(eq(schema.matches.lobbyId, lobbyId), isNull(schema.matches.finishedAt)))
      .returning({ id: schema.matches.id });
    const ids = await lobbyPlayerIds(tx, lobbyId);
    await notifyManyTx(
      tx,
      ids.filter((p) => p !== actorId),
      lobbyCancelledText(lobbyId),
    );
    await tx.insert(schema.auditLog).values({
      actorId,
      action: "lobby.cancelled",
      entity: "lobbies",
      entityId: lobbyId,
      data: voided.length ? { status: lobby.status, voidedMatchId: voided[0].id } : { status: lobby.status },
    });
    return true;
  });
}

/** Organizador dá mais tempo: todo mundo que ainda não confirmou ganha um prazo novo. */
export async function extendCheckinTx(db: AnyDb, lobbyId: string, now = new Date()): Promise<CheckinResult> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "full") return { ok: false, error: "Lobby não está em check-in." };
    if (await checkinBlocker(tx, lobby, now))
      return { ok: false, error: "O check-in está pausado: outra partida ainda está rolando." };
    const s = await getSettings(tx);
    const lp = schema.lobbyPlayers;
    const r = await tx
      .update(lp)
      .set({ checkinDueAt: checkinDueAt(now, null, s) })
      .where(and(eq(lp.lobbyId, lobbyId), eq(lp.waitlist, false), isNull(lp.checkedInAt)))
      .returning({ playerId: lp.playerId });
    return r.length ? { ok: true } : { ok: false, error: "Todo mundo já confirmou." };
  });
}

/** Todos os confirmados fizeram check-in? (condição para montar os times) */
export async function checkinComplete(tx: AnyDb, lobbyId: string): Promise<boolean> {
  const lp = schema.lobbyPlayers;
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(lp)
    .where(and(eq(lp.lobbyId, lobbyId), eq(lp.waitlist, false), isNull(lp.checkedInAt)));
  return Number(row?.n ?? 0) === 0;
}
