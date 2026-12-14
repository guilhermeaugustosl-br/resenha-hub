"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { isAgendaHour, isDay } from "@/lib/agenda";
import { toggleVoteTx } from "@/lib/agenda-db";
import type { AnyDb } from "@/lib/lobby-db";

/** Marca/desmarca "posso jogar" num horário da agenda. */
export async function toggleAgendaVote(day: string, hour: number): Promise<{ error?: string }> {
  const me = await requirePlayer();
  if (typeof day !== "string" || !isDay(day) || typeof hour !== "number" || !isAgendaHour(hour))
    return { error: "Horário inválido." };
  const r = await toggleVoteTx(getDb() as AnyDb, me.id, { day, hour });
  revalidatePath("/agenda");
  revalidatePath("/");
  return r.ok ? {} : { error: r.error };
}
