"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import {
  fillWithTestPlayersTx,
  purgeTestDataTx,
  setLevelTx,
  setRoleTx,
} from "@/lib/admin-db";
import { withAuditTx } from "@/lib/audit";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idOf = (form: FormData, key: string) => {
  const v = String(form.get(key) ?? "");
  return UUID.test(v) ? v : null;
};

export async function setPlayerLevel(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = idOf(form, "playerId");
  const level = Number(form.get("level"));
  if (!id) return;
  await withAuditTx(
    getDb() as AnyDb,
    (tx) => setLevelTx(tx, id, level),
    (r) =>
      r.ok && {
        actorId: me.id,
        action: "player.level_set",
        entity: "players",
        entityId: id,
        data: { level, ...(r.count ? { replayed: r.count } : {}) },
      },
  );
  revalidatePath("/admin/jogadores");
}

export async function setPlayerRole(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = idOf(form, "playerId");
  const role = form.get("role");
  if (!id || (role !== "member" && role !== "organizer")) return;
  // O audit_log (player.role_set) sai do gatilho do banco, na mesma transação.
  await setRoleTx(getDb() as AnyDb, me.id, id, role);
  revalidatePath("/admin/jogadores");
  revalidatePath("/admin/auditoria");
}

export async function fillLobbyWithTestPlayers(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = idOf(form, "id");
  if (!id) return;
  await withAuditTx(
    getDb() as AnyDb,
    (tx) => fillWithTestPlayersTx(tx, id),
    (r) =>
      r.ok &&
      !!r.count && {
        actorId: me.id,
        action: "lobby.test_filled",
        entity: "lobbies",
        entityId: id,
        data: { count: r.count },
      },
  );
  revalidatePath(`/lobbies/${id}`);
}

export async function purgeTestData(): Promise<void> {
  const me = await requirePlayer("admin");
  await withAuditTx(
    getDb() as AnyDb,
    (tx) => purgeTestDataTx(tx),
    (r) =>
      r.ok &&
      !!r.count && {
        actorId: me.id,
        action: "test.purged",
        entity: "players",
        data: { count: r.count },
      },
  );
  revalidatePath("/admin/jogadores");
  revalidatePath("/lobbies");
  revalidatePath("/ranking");
}
