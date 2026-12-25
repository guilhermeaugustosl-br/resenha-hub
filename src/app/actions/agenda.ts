"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { agendaHours, isAgendaHour, isDay } from "@/lib/agenda";
import { setVotesTx, toggleVoteTx } from "@/lib/agenda-db";
import type { AnyDb } from "@/lib/lobby-db";

type Result = { error?: string };

function done(r: { ok: true } | { ok: false; error: string }): Result {
  revalidatePath("/agenda");
  revalidatePath("/");
  return r.ok ? {} : { error: r.error };
}

/** Marca/desmarca "posso jogar" num horário da agenda. */
export async function toggleAgendaVote(day: string, hour: number): Promise<Result> {
  const me = await requirePlayer();
  if (typeof day !== "string" || !isDay(day) || typeof hour !== "number" || !isAgendaHour(hour))
    return { error: "Horário inválido." };
  return done(await toggleVoteTx(getDb() as AnyDb, me.id, { day, hour }));
}

/** Marca ou desmarca de uma vez todos os meus horários do dia que ainda não fecharam. */
export async function setAllAgendaVotes(day: string, marked: boolean): Promise<Result> {
  const me = await requirePlayer();
  if (typeof day !== "string" || !isDay(day) || typeof marked !== "boolean") return { error: "Dia inválido." };
  return done(await setVotesTx(getDb() as AnyDb, me.id, day, agendaHours(), marked));
}
