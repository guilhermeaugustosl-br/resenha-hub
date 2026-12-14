"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { isUniqueViolation } from "@/lib/db-errors";
import { fieldErrors, profileSchema } from "@/lib/validation";
import type { FormState } from "./types";

export async function updateProfile(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const me = await requirePlayer();
  const parsed = profileSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  try {
    await getDb()
      .update(schema.players)
      .set({
        nickname: parsed.data.nickname,
        steamId64: parsed.data.steamId,
        gcId: parsed.data.gcId,
        gcLevel: parsed.data.gcLevel,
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
