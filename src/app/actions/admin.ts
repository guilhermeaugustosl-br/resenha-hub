"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import {
  deletePlayerTx,
  fillWithTestPlayersTx,
  purgeTestDataTx,
  setLevelTx,
  setRoleTx,
  updatePlayerTx,
} from "@/lib/admin-db";
import { withAuditTx } from "@/lib/audit";
import { requirePlayer } from "@/lib/auth";
import { isUniqueViolation } from "@/lib/db-errors";
import type { AnyDb } from "@/lib/lobby-db";
import { canManageUser, ROLES, roleLabel, type Role } from "@/lib/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { fieldErrors, profileSchema } from "@/lib/validation";
import { recado, recadoErro } from "@/lib/recado";
import type { FormState } from "./types";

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
  // Nível de quem está acima (ou do mesmo nível) não é mexido por aqui.
  const [target] = await getDb()
    .select({ id: schema.players.id, role: schema.players.role })
    .from(schema.players)
    .where(eq(schema.players.id, id))
    .limit(1);
  if (!target || (target.id !== me.id && !canManageUser(me, target))) return;
  const r = await withAuditTx(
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
  if (r.ok) await recado("Nível salvo");
  else await recadoErro(r.error);
  revalidatePath("/admin/usuarios");
  revalidatePath(`/admin/usuarios/${id}`);
}

export async function setPlayerRole(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const me = await requirePlayer("admin");
  const id = idOf(form, "playerId");
  const role = String(form.get("role") ?? "");
  if (!id || !(ROLES as string[]).includes(role)) return { error: "Papel inválido." };
  // O audit_log (player.role_set) sai do gatilho do banco, na mesma transação.
  const r = await setRoleTx(getDb() as AnyDb, me.id, id, role as Role);
  if (!r.ok) return { error: r.error };
  revalidateUsers(id);
  return { ok: `Papel salvo: ${roleLabel[role as Role]}.` };
}

export async function updatePlayer(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const me = await requirePlayer("admin");
  const id = idOf(form, "playerId");
  if (!id) return { error: "Jogador inválido." };
  const parsed = profileSchema.safeParse({
    nickname: form.get("nickname") ?? "",
    steamId: form.get("steamId") ?? "",
  });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  try {
    const r = await updatePlayerTx(getDb() as AnyDb, me.id, id, {
      nickname: parsed.data.nickname,
      steamId64: parsed.data.steamId,
    });
    if (!r.ok) return { error: r.error };
  } catch (err) {
    if (isUniqueViolation(err))
      return { error: "Esse nick ou SteamID64 já é de outro jogador." };
    throw err;
  }
  revalidateUsers(id);
  return { ok: "Dados salvos." };
}

/**
 * Exclui o jogador (some da lista e não entra mais) e apaga o login no
 * Supabase Auth, liberando o e-mail. O histórico de partidas continua.
 */
export async function deletePlayer(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const me = await requirePlayer("admin");
  const id = idOf(form, "playerId");
  if (!id) return { error: "Jogador inválido." };
  const r = await deletePlayerTx(getDb() as AnyDb, me.id, id);
  if (!r.ok) return { error: r.error };
  if (r.userId) {
    const { error } = await createSupabaseAdminClient().auth.admin.deleteUser(r.userId);
    // O jogador já não entra (status "deleted"); só o e-mail fica preso.
    if (error) console.error("deletePlayer auth", error.message);
  }
  revalidateUsers(id);
  revalidatePath("/ranking");
  return { ok: "Jogador excluído." };
}

function revalidateUsers(id: string) {
  revalidatePath("/admin/usuarios");
  revalidatePath(`/admin/usuarios/${id}`);
  revalidatePath("/admin/auditoria");
}

export async function fillLobbyWithTestPlayers(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = idOf(form, "id");
  if (!id) return;
  const r = await withAuditTx(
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
  if (r.ok) await recado("Lobby completo", { texto: "As vagas têm jogadores de teste." });
  else await recadoErro(r.error);
  revalidatePath(`/lobbies/${id}`);
}

export async function purgeTestData(): Promise<void> {
  const me = await requirePlayer("admin");
  const r = await withAuditTx(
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
  if (r.ok) await recado("Dados de teste apagados", { tom: "neutro" });
  else await recadoErro(r.error);
  revalidatePath("/admin/usuarios");
  revalidatePath("/lobbies");
  revalidatePath("/ranking");
}
