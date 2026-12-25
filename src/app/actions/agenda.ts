"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { isAgendaHour, isDay } from "@/lib/agenda";
import { copyTodayTx, saveVotesTx, toggleVoteTx } from "@/lib/agenda-db";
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

const validHours = (hours: unknown): hours is number[] =>
  Array.isArray(hours) && hours.every((h) => typeof h === "number" && isAgendaHour(h));

/** Salva de uma vez os horários que a pessoa escolheu na grade: uns para marcar, outros para desmarcar. */
export async function saveAgendaVotes(day: string, mark: number[], unmark: number[]): Promise<Result> {
  const me = await requirePlayer();
  if (typeof day !== "string" || !isDay(day)) return { error: "Dia inválido." };
  if (!validHours(mark) || !validHours(unmark)) return { error: "Horário inválido." };
  return done(await saveVotesTx(getDb() as AnyDb, me.id, day, { mark, unmark }));
}

/** Copia para amanhã os horários de hoje mostrados na tela. `day` é o amanhã que a pessoa estava vendo. */
export async function copyAgendaToTomorrow(day: string, hours: number[]): Promise<Result> {
  const me = await requirePlayer();
  if (!validHours(hours)) return { error: "Horário inválido." };
  if (typeof day !== "string" || !isDay(day)) return { error: "Dia inválido." };
  return done(await copyTodayTx(getDb() as AnyDb, me.id, day, hours));
}
