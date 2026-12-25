"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { addDays, agendaHours, brNow, isAgendaHour, isDay } from "@/lib/agenda";
import { copyTodayTx, setVotesTx, toggleVoteTx } from "@/lib/agenda-db";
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

/** Copia para amanhã os horários de hoje mostrados na tela. `day` é o amanhã que a pessoa estava vendo. */
export async function copyAgendaToTomorrow(day: string, hours: number[]): Promise<Result> {
  const me = await requirePlayer();
  if (!Array.isArray(hours) || !hours.every((h) => typeof h === "number" && isAgendaHour(h)))
    return { error: "Horário inválido." };
  // Página aberta desde ontem: "amanhã" já é outro dia.
  if (day !== addDays(brNow().day, 1)) return { error: "O dia virou. Recarregue a página e tente de novo." };
  return done(await copyTodayTx(getDb() as AnyDb, me.id, hours));
}
