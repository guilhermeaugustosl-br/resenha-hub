/** "Bora mais uma": outro lobby com os mesmos jogadores da partida que acabou. */
import { and, asc, desc, eq, ne } from "drizzle-orm";
import * as schema from "@/db/schema";
import { splitRoster } from "./lobby";
import { lockLobby, syncCheckinTx, type AnyDb } from "./lobby-db";
import { rematchOpenText } from "./notifications";
import { notifyAllMembersTx } from "./notifications-db";

/** Depois disso a galera já foi embora: melhor abrir um lobby normal. */
export const REMATCH_WINDOW_MS = 3 * 60 * 60_000;

type Result = { ok: true; lobbyId: string } | { ok: false; error: string };

/** Lobby que já nasceu desta partida (cancelado não conta, dá para chamar de novo). */
async function nextLobby(db: AnyDb, lobbyId: string): Promise<string | null> {
  const l = schema.lobbies;
  const [row] = await db
    .select({ id: l.id })
    .from(l)
    .where(and(eq(l.rematchOf, lobbyId), ne(l.status, "cancelled")))
    .orderBy(desc(l.createdAt))
    .limit(1);
  return row?.id ?? null;
}

/** A partida deste lobby acabou há pouco? */
async function justFinished(db: AnyDb, lobbyId: string, now: Date): Promise<boolean> {
  const [row] = await db
    .select({ status: schema.lobbies.status, finishedAt: schema.matches.finishedAt })
    .from(schema.lobbies)
    .innerJoin(schema.matches, eq(schema.matches.lobbyId, schema.lobbies.id))
    .where(eq(schema.lobbies.id, lobbyId))
    .limit(1);
  return (
    row?.status === "finished" && !!row.finishedAt && now.getTime() - row.finishedAt.getTime() < REMATCH_WINDOW_MS
  );
}

/** Para a página da partida: já tem outro lobby? Ainda dá para chamar? */
export async function rematchState(
  db: AnyDb,
  lobbyId: string,
  now = new Date(),
): Promise<{ nextLobbyId: string | null; canStart: boolean }> {
  if (!(await justFinished(db, lobbyId, now))) return { nextLobbyId: null, canStart: false };
  const nextLobbyId = await nextLobby(db, lobbyId);
  return { nextLobbyId, canStart: !nextLobbyId };
}

/**
 * Cria o lobby com os mesmos jogadores (e a mesma fila, na ordem), formato,
 * servidor e tipo (treino ou valendo). O check-in começa na hora: quem chamou
 * já entra confirmado, os outros confirmam e quem não confirmar só perde a
 * vaga. Dois organizadores tocando juntos caem no mesmo lobby.
 */
export async function startRematchTx(
  db: AnyDb,
  lobbyId: string,
  actor: { id: string; nickname: string },
  now = new Date(),
): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const old = await lockLobby(tx, lobbyId);
    if (!old) return { ok: false, error: "Partida não encontrada." };
    const existing = await nextLobby(tx, lobbyId);
    if (existing) return { ok: true, lobbyId: existing };
    if (!(await justFinished(tx, lobbyId, now)))
      return { ok: false, error: "Só dá para chamar mais uma logo depois da partida. Abra um lobby novo." };

    const lp = schema.lobbyPlayers;
    const p = schema.players;
    // Conta desativada ou sem SteamID não entra em lobby (jogador de teste não precisa de SteamID).
    const rows = (
      await tx
        .select({
          playerId: lp.playerId,
          waitlist: lp.waitlist,
          joinedAt: lp.joinedAt,
          steamId64: p.steamId64,
          isTest: p.isTest,
        })
        .from(lp)
        .innerJoin(p, eq(p.id, lp.playerId))
        .where(and(eq(lp.lobbyId, lobbyId), eq(p.status, "active")))
        .orderBy(asc(lp.joinedAt))
    ).filter((r) => r.steamId64 || r.isTest);
    const { confirmed, waitlist } = splitRoster(rows);
    const roster = [...confirmed, ...waitlist];

    const [season] = await tx
      .select({ id: schema.seasons.id })
      .from(schema.seasons)
      .where(eq(schema.seasons.isActive, true))
      .limit(1);
    const [server] = old.serverId
      ? await tx
          .select({ id: schema.gameServers.id })
          .from(schema.gameServers)
          .where(and(eq(schema.gameServers.id, old.serverId), eq(schema.gameServers.isActive, true)))
          .limit(1)
      : [];
    const [lobby] = await tx
      .insert(schema.lobbies)
      .values({
        createdBy: actor.id,
        format: old.format,
        maxPlayers: old.maxPlayers,
        serverId: server?.id ?? null,
        practice: old.practice,
        seasonId: old.practice ? null : (season?.id ?? null),
        status: roster.length >= old.maxPlayers ? "full" : "open",
        rematchOf: old.id,
        createdAt: now,
      })
      .returning({ id: schema.lobbies.id });
    if (roster.length)
      await tx.insert(lp).values(
        roster.map((r, i) => ({
          lobbyId: lobby.id,
          playerId: r.playerId,
          // 1 ms entre um e outro: a ordem da fila é a ordem de chegada.
          joinedAt: new Date(now.getTime() + i),
          waitlist: i >= old.maxPlayers,
          checkedInAt: r.playerId === actor.id && i < old.maxPlayers ? now : null,
        })),
      );
    await tx.insert(schema.auditLog).values({
      actorId: actor.id,
      action: "lobby.rematch",
      entity: "lobbies",
      entityId: lobby.id,
      data: { from: old.id },
    });
    // Os do lobby recebem o aviso do check-in; o resto, o convite para a fila.
    await notifyAllMembersTx(
      tx,
      [actor.id, ...roster.map((r) => r.playerId)],
      rematchOpenText({ lobbyId: lobby.id, creator: actor.nickname }),
    );
    await syncCheckinTx(tx, lobby.id, now);
    return { ok: true, lobbyId: lobby.id };
  });
}
