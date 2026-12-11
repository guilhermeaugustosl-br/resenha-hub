/**
 * Operações de lobby no banco. Recebem a transação, então rodam iguais no
 * app (postgres-js) e nos testes (PGlite).
 */
import { and, asc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import { checkinDueAt, checkinIsOpen } from "./discipline";
import { afterLeave, placeJoin, rosterIsEditable } from "./lobby";
import { activeSuspension, applyStrikeTx, getSettings } from "./penalties-db";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyDb = PgDatabase<PgQueryResultHKT, typeof schema, any>;
type Lobby = typeof schema.lobbies.$inferSelect;

/** Trava o lobby (FOR UPDATE): entradas e saídas simultâneas ficam em fila. */
export async function lockLobby(tx: AnyDb, lobbyId: string): Promise<Lobby | null> {
  const [lobby] = await tx.select().from(schema.lobbies).where(eq(schema.lobbies.id, lobbyId)).for("update").limit(1);
  return lobby ?? null;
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
  }
  if (next.status !== lobby.status) {
    await tx.update(schema.lobbies).set({ status: next.status }).where(eq(schema.lobbies.id, lobby.id));
  }
  return true;
}

/** Entrar: trava, confere se ainda dá para mexer na lista e entra. Suspenso não entra. */
export async function joinLobbyTx(db: AnyDb, lobbyId: string, playerId: string, now = new Date()): Promise<boolean> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (!lobby || !rosterIsEditable(lobby.status)) return false;
    if (await activeSuspension(tx, playerId, now)) return false;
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

/**
 * Acerta o check-in do lobby (chamar com o lobby travado):
 * 1. Lobby não lotado: ninguém corre prazo (quem já confirmou continua confirmado).
 * 2. Quem estourou o prazo sem confirmar sai do lobby, o primeiro da fila sobe
 *    e a falta (no-show) entra na escada de punições.
 * 3. Lotado e check-in aberto: quem ainda não tem prazo ganha um. Jogador de
 *    teste confirma sozinho.
 * Devolve quem foi tirado por no-show.
 */
export async function syncCheckinTx(tx: AnyDb, lobbyId: string, now = new Date()): Promise<string[]> {
  const lp = schema.lobbyPlayers;
  const removed: string[] = [];
  let settings: Awaited<ReturnType<typeof getSettings>> | null = null;
  // Cada saída pode subir alguém da fila, que ganha prazo novo: repete até estabilizar.
  for (let round = 0; round < 50; round++) {
    const [lobby] = await tx.select().from(schema.lobbies).where(eq(schema.lobbies.id, lobbyId)).limit(1);
    if (!lobby || !rosterIsEditable(lobby.status)) return removed;
    if (lobby.status !== "full") {
      await tx
        .update(lp)
        .set({ checkinDueAt: null })
        .where(and(eq(lp.lobbyId, lobbyId), isNull(lp.checkedInAt)));
      return removed;
    }
    settings ??= await getSettings(tx);
    if (!checkinIsOpen(now, lobby.scheduledAt, settings)) return removed;

    const [late] = await tx
      .select({ playerId: lp.playerId })
      .from(lp)
      .where(and(eq(lp.lobbyId, lobbyId), eq(lp.waitlist, false), isNull(lp.checkedInAt), lt(lp.checkinDueAt, now)))
      .orderBy(asc(lp.joinedAt))
      .limit(1);
    if (late) {
      await removeFromLobby(tx, lobby, late.playerId);
      await tx.insert(schema.auditLog).values({
        actorId: null,
        action: "lobby.checkin_missed",
        entity: "lobbies",
        entityId: lobbyId,
        data: { playerId: late.playerId },
      });
      await applyStrikeTx(tx, { playerId: late.playerId, reason: "no_show", lobbyId, actorId: null, now, settings });
      removed.push(late.playerId);
      continue;
    }

    // Jogadores de teste confirmam sozinhos (para o Gui testar sem 10 pessoas).
    const testIds = tx.select({ id: schema.players.id }).from(schema.players).where(eq(schema.players.isTest, true));
    await tx
      .update(lp)
      .set({ checkedInAt: now })
      .where(
        and(eq(lp.lobbyId, lobbyId), eq(lp.waitlist, false), isNull(lp.checkedInAt), inArray(lp.playerId, testIds)),
      );
    await tx
      .update(lp)
      .set({ checkinDueAt: checkinDueAt(now, lobby.scheduledAt, settings) })
      .where(and(eq(lp.lobbyId, lobbyId), eq(lp.waitlist, false), isNull(lp.checkedInAt), isNull(lp.checkinDueAt)));
    return removed;
  }
  return removed;
}

/** Atualiza o check-in numa transação própria (ao abrir a página do lobby). */
export async function refreshCheckinTx(db: AnyDb, lobbyId: string, now = new Date()): Promise<string[]> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (!lobby || lobby.status !== "full") return [];
    return syncCheckinTx(tx, lobbyId, now);
  });
}

type CheckinResult = { ok: true } | { ok: false; error: string };

/** "Estou pronto": confirma presença. Organizador pode confirmar por alguém. */
export async function checkInTx(db: AnyDb, lobbyId: string, playerId: string, now = new Date()): Promise<CheckinResult> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "full") return { ok: false, error: "O check-in só vale com o lobby lotado." };
    // Antes de confirmar, aplica prazos vencidos (quem perdeu o prazo não volta confirmando).
    await syncCheckinTx(tx, lobbyId, now);
    const lp = schema.lobbyPlayers;
    const updated = await tx
      .update(lp)
      .set({ checkedInAt: now })
      .where(
        and(eq(lp.lobbyId, lobbyId), eq(lp.playerId, playerId), eq(lp.waitlist, false), isNull(lp.checkedInAt)),
      )
      .returning({ playerId: lp.playerId });
    return updated.length ? { ok: true } : { ok: false, error: "Nada para confirmar." };
  });
}

/** Organizador dá mais tempo: todo mundo que ainda não confirmou ganha um prazo novo. */
export async function extendCheckinTx(db: AnyDb, lobbyId: string, now = new Date()): Promise<CheckinResult> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "full") return { ok: false, error: "Lobby não está em check-in." };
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
