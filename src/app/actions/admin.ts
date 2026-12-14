"use server";

import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import {
  fillWithTestPlayersTx,
  purgeTestDataTx,
  setLevelTx,
  setRoleTx,
} from "@/lib/admin-db";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idOf = (form: FormData, key: string) => {
  const v = String(form.get(key) ?? "");
  return UUID.test(v) ? v : null;
};

async function audit(
  actorId: string,
  action: string,
  entity: string,
  entityId: string | null,
  data?: Record<string, unknown>,
) {
  await getDb()
    .insert(schema.auditLog)
    .values({ actorId, action, entity, entityId, data });
}

export async function setPlayerLevel(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = idOf(form, "playerId");
  const level = Number(form.get("level"));
  if (!id) return;
  const r = await setLevelTx(getDb() as AnyDb, id, level);
  if (r.ok)
    await audit(me.id, "player.level_set", "players", id, {
      level,
      ...(r.count ? { replayed: r.count } : {}),
    });
  revalidatePath("/admin/jogadores");
}

export async function setPlayerRole(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = idOf(form, "playerId");
  const role = form.get("role");
  if (!id || (role !== "member" && role !== "organizer")) return;
  const r = await setRoleTx(getDb() as AnyDb, me.id, id, role);
  if (r.ok) await audit(me.id, "player.role_set", "players", id, { role });
  revalidatePath("/admin/jogadores");
}

export async function fillLobbyWithTestPlayers(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = idOf(form, "id");
  if (!id) return;
  const r = await fillWithTestPlayersTx(getDb() as AnyDb, id);
  if (r.ok && r.count)
    await audit(me.id, "lobby.test_filled", "lobbies", id, { count: r.count });
  revalidatePath(`/lobbies/${id}`);
}

export async function purgeTestData(): Promise<void> {
  const me = await requirePlayer("admin");
  const r = await purgeTestDataTx(getDb() as AnyDb);
  if (r.ok && r.count)
    await audit(me.id, "test.purged", "players", null, { count: r.count });
  revalidatePath("/admin/jogadores");
  revalidatePath("/lobbies");
  revalidatePath("/ranking");
}
