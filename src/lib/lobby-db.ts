/**
 * Operações de lobby no banco. Recebem a transação, então rodam iguais no
 * app (postgres-js) e nos testes (PGlite).
 */
import { and, asc, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import { afterLeave, placeJoin, rosterIsEditable } from "./lobby";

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

/** Entrar: trava, confere se ainda dá para mexer na lista e entra. */
export async function joinLobbyTx(db: AnyDb, lobbyId: string, playerId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const lobby = await lockLobby(tx as AnyDb, lobbyId);
    if (!lobby || !rosterIsEditable(lobby.status)) return false;
    return addToLobby(tx as AnyDb, lobby, playerId);
  });
}

/** Sair (ou ser tirado): mesma trava e mesma regra de promoção da fila. */
export async function leaveLobbyTx(db: AnyDb, lobbyId: string, playerId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const lobby = await lockLobby(tx as AnyDb, lobbyId);
    if (!lobby || !rosterIsEditable(lobby.status)) return false;
    return removeFromLobby(tx as AnyDb, lobby, playerId);
  });
}
