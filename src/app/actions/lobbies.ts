"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { parseBrasiliaLocal } from "@/lib/lobby";
import { addToLobby, joinLobbyTx, leaveLobbyTx, type AnyDb } from "@/lib/lobby-db";
import { hasRole } from "@/lib/permissions";
import { fieldErrors, lobbySchema } from "@/lib/validation";
import type { FormState } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function idFrom(form: FormData, key = "id"): string | null {
  const v = String(form.get(key) ?? "");
  return UUID.test(v) ? v : null;
}

export async function createLobby(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer("organizer");
  const parsed = lobbySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  let scheduledAt: Date | null = null;
  if (parsed.data.scheduledAt) {
    scheduledAt = parseBrasiliaLocal(parsed.data.scheduledAt);
    if (!scheduledAt) return { fields: { scheduledAt: "Data e hora inválidas." } };
  }

  const db = getDb();
  const lobbyId = await db.transaction(async (tx) => {
    const [season] = await tx
      .select({ id: schema.seasons.id })
      .from(schema.seasons)
      .where(eq(schema.seasons.isActive, true))
      .limit(1);
    const [lobby] = await tx
      .insert(schema.lobbies)
      .values({
        createdBy: me.id,
        format: parsed.data.format,
        scheduledAt,
        serverId: parsed.data.serverId,
        seasonId: season?.id ?? null,
      })
      .returning();
    if (parsed.data.iPlay) await addToLobby(tx as AnyDb, lobby, me.id);
    await tx.insert(schema.auditLog).values({ actorId: me.id, action: "lobby.created", entity: "lobbies", entityId: lobby.id });
    return lobby.id;
  });
  revalidatePath("/lobbies");
  redirect(`/lobbies/${lobbyId}`);
}

export async function joinLobby(form: FormData): Promise<void> {
  const me = await requirePlayer();
  const id = idFrom(form);
  if (!id) return;
  await joinLobbyTx(getDb() as AnyDb, id, me.id);
  revalidatePath(`/lobbies/${id}`);
}

export async function leaveLobby(form: FormData): Promise<void> {
  const me = await requirePlayer();
  const id = idFrom(form);
  if (!id) return;
  await leaveLobbyTx(getDb() as AnyDb, id, me.id);
  revalidatePath(`/lobbies/${id}`);
}

export async function kickFromLobby(form: FormData): Promise<void> {
  const me = await requirePlayer("organizer");
  const id = idFrom(form);
  const playerId = idFrom(form, "playerId");
  if (!id || !playerId) return;
  if (await leaveLobbyTx(getDb() as AnyDb, id, playerId)) {
    await getDb().insert(schema.auditLog).values({
      actorId: me.id,
      action: "lobby.kicked",
      entity: "lobbies",
      entityId: id,
      data: { playerId },
    });
  }
  revalidatePath(`/lobbies/${id}`);
}

export async function cancelLobby(form: FormData): Promise<void> {
  const me = await requirePlayer("organizer");
  const id = idFrom(form);
  if (!id) return;
  const db = getDb();
  const [lobby] = await db.select().from(schema.lobbies).where(eq(schema.lobbies.id, id)).limit(1);
  // Organizador cancela os próprios lobbies; admin cancela qualquer um.
  if (!lobby || (lobby.createdBy !== me.id && !hasRole(me.role, "admin"))) return;
  if (lobby.status === "finished" || lobby.status === "cancelled") return;
  await db.update(schema.lobbies).set({ status: "cancelled" }).where(eq(schema.lobbies.id, id));
  await db.insert(schema.auditLog).values({ actorId: me.id, action: "lobby.cancelled", entity: "lobbies", entityId: id });
  revalidatePath(`/lobbies/${id}`);
  revalidatePath("/lobbies");
}
