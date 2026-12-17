"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { MAX_AVATAR_BYTES, sniffImageType } from "@/lib/avatar";
import { deleteOwnAvatar, fetchSteamAvatar, storeAvatar } from "@/lib/avatar-server";
import { isUniqueViolation } from "@/lib/db-errors";
import { csRolesSchema } from "@/lib/cs-roles";
import { fieldErrors, profileSchema } from "@/lib/validation";
import type { FormState } from "./types";

export async function updateProfile(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const me = await requirePlayer();
  const parsed = profileSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  // Sem foto ainda e acabou de informar o SteamID: já tenta puxar a foto da Steam.
  const steamAvatar =
    !me.avatarUrl && parsed.data.steamId && parsed.data.steamId !== me.steamId64
      ? await fetchSteamAvatar(parsed.data.steamId)
      : null;

  try {
    await getDb()
      .update(schema.players)
      .set({
        nickname: parsed.data.nickname,
        steamId64: parsed.data.steamId,
        ...(steamAvatar ? { avatarUrl: steamAvatar } : {}),
      })
      .where(eq(schema.players.id, me.id));
  } catch (err) {
    if (isUniqueViolation(err, "players_nickname_lower_idx"))
      return { fields: { nickname: "Esse nick já está em uso." } };
    if (isUniqueViolation(err))
      return { fields: { steamId: "Esse SteamID já está em outro perfil." } };
    throw err;
  }
  revalidatePath("/perfil");
  revalidatePath("/bem-vindo");
  return { ok: "Perfil salvo." };
}

/**
 * "Minhas funções": função principal e secundária. Sempre grava no perfil de
 * quem está logado (me.id); não existe forma de mudar as funções de outra pessoa.
 */
export async function updateCsRoles(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer();
  const parsed = csRolesSchema.safeParse({ main: form.get("main") ?? "", alt: form.get("alt") ?? "" });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  await getDb()
    .update(schema.players)
    .set({ csRoleMain: parsed.data.main, csRoleAlt: parsed.data.alt })
    .where(eq(schema.players.id, me.id));
  revalidatePath("/perfil");
  revalidatePath(`/jogadores/${me.id}`);
  return { ok: parsed.data.main ? "Funções salvas." : "Funções removidas." };
}

function revalidateAvatar(playerId: string) {
  revalidatePath("/perfil");
  revalidatePath(`/jogadores/${playerId}`);
  revalidatePath("/", "layout");
}

async function setAvatar(playerId: string, url: string | null) {
  await getDb().update(schema.players).set({ avatarUrl: url }).where(eq(schema.players.id, playerId));
}

/** Foto enviada pelo jogador (o navegador já recortou e reduziu). */
export async function uploadAvatar(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer();
  const file = form.get("avatar");
  if (!(file instanceof Blob) || file.size === 0) return { error: "Escolha uma foto." };
  if (file.size > MAX_AVATAR_BYTES) return { error: "Foto grande demais (máximo 512 KB depois de reduzida)." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) return { error: "Formato não aceito. Use JPG, PNG ou WebP." };

  let url: string;
  try {
    url = await storeAvatar(me.id, bytes, type);
  } catch (err) {
    console.error("upload de foto falhou", err);
    return { error: "Não deu para salvar a foto agora. Tente de novo em instantes." };
  }
  await setAvatar(me.id, url);
  await deleteOwnAvatar(me.avatarUrl);
  revalidateAvatar(me.id);
  return { ok: "Foto atualizada." };
}

/** Usa a foto pública do perfil Steam (pelo SteamID64 do perfil). */
export async function applySteamAvatar(_prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const me = await requirePlayer();
  if (!me.steamId64) return { error: "Salve seu SteamID64 primeiro." };
  const url = await fetchSteamAvatar(me.steamId64);
  if (!url)
    return {
      error: "Não achei foto nesse perfil Steam. Confira se o perfil está público e tem foto.",
    };
  await setAvatar(me.id, url);
  if (url !== me.avatarUrl) await deleteOwnAvatar(me.avatarUrl);
  revalidateAvatar(me.id);
  return { ok: "Foto da Steam aplicada." };
}

export async function removeAvatar(_prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const me = await requirePlayer();
  await setAvatar(me.id, null);
  await deleteOwnAvatar(me.avatarUrl);
  revalidateAvatar(me.id);
  return { ok: "Foto removida." };
}
