"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb, schema } from "@/db";
import { deleteOwnAccountTx } from "@/lib/admin-db";
import { requirePlayer } from "@/lib/auth";
import { MAX_AVATAR_BYTES, sniffImageType } from "@/lib/avatar";
import { deleteOwnAvatar, fetchSteamAvatar, storeAvatar } from "@/lib/avatar-server";
import { isUniqueViolation } from "@/lib/db-errors";
import { csRolesSchema } from "@/lib/cs-roles";
import type { AnyDb } from "@/lib/lobby-db";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fieldErrors, profileSchema } from "@/lib/validation";
import type { FormState } from "./types";

/** Já tem stats do servidor numa partida que ainda está em jogo? */
async function playingNow(playerId: string): Promise<boolean> {
  const s = schema.matchPlayerMapStats;
  const [row] = await getDb()
    .select({ id: s.matchId })
    .from(s)
    .innerJoin(schema.matches, eq(schema.matches.id, s.matchId))
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
    .where(and(eq(s.playerId, playerId), eq(schema.lobbies.status, "live")))
    .limit(1);
  return !!row;
}

export async function updateProfile(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const me = await requirePlayer();
  const parsed = profileSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  // As stats chegam do servidor pelo SteamID: trocar no meio da partida faria
  // o jogador deixar de receber as dele (e escapar do desconto no RP).
  if (me.steamId64 && parsed.data.steamId !== me.steamId64 && (await playingNow(me.id)))
    return { fields: { steamId: "Você está numa partida em andamento. Troque o SteamID depois que ela acabar." } };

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

/**
 * "Excluir minha conta": só a de quem está logado (me.id), nunca a de outra
 * pessoa. O cadastro e o login somem; o histórico de partidas fica.
 */
export async function deleteMyAccount(_prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const me = await requirePlayer();
  const r = await deleteOwnAccountTx(getDb() as AnyDb, me.id);
  if (!r.ok) return { error: r.error };

  await deleteOwnAvatar(r.avatarUrl);
  let loginDeleted = true;
  if (r.userId) {
    const { error } = await createSupabaseAdminClient().auth.admin.deleteUser(r.userId);
    if (error) {
      // A conta já não entra (status "deleted"), mas o e-mail ficou no login: avisa.
      console.error("deleteMyAccount auth", error.message);
      loginDeleted = false;
    }
  }
  // Limpa os cookies deste aparelho; o login já não existe, então erro aqui não importa.
  await (await createSupabaseServerClient()).auth.signOut().catch(() => null);
  revalidatePath("/", "layout");
  redirect(loginDeleted ? "/login?aviso=conta-excluida" : "/login?aviso=conta-excluida-email");
}
