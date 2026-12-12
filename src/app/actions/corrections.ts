"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { correctMatchTx, type Correction } from "@/lib/correction-db";
import type { AnyDb } from "@/lib/lobby-db";
import type { MapScore } from "@/lib/result";
import type { FormState } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const num = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : Number(s);
};

function recalcText(r: { before: string | null; after: string | null; replayed: number; players: number }) {
  return r.replayed
    ? ` Ratings refeitos nesta e em ${r.replayed} partida${r.replayed > 1 ? "s" : ""} depois dela (${r.players} jogadores).`
    : ` Ratings de ${r.players} jogadores refeitos.`;
}

/** Admin corrige o placar e/ou o vencedor de uma partida encerrada (ou restaura uma anulada). */
export async function correctMatchResult(_: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer("admin");
  const id = String(form.get("matchId") ?? "");
  if (!UUID.test(id)) return { error: "Partida inválida." };
  const maps: MapScore[] = [];
  for (const order of [1, 2, 3]) {
    if (!form.has(`a${order}`)) continue;
    maps.push({ order, scoreA: num(form.get(`a${order}`)), scoreB: num(form.get(`b${order}`)) });
  }
  const w = form.get("winner");
  const change: Correction = {
    kind: "correct",
    maps,
    winner: w === "A" || w === "B" ? w : null,
  };
  const r = await correctMatchTx(getDb() as AnyDb, id, change, me.id, String(form.get("reason") ?? ""));
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  return { ok: `Resultado corrigido.${recalcText(r)}` };
}

/** Admin anula a partida: ela deixa de contar para rating, ranking, stats e temporada. */
export async function voidMatchResult(_: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer("admin");
  const id = String(form.get("matchId") ?? "");
  if (!UUID.test(id)) return { error: "Partida inválida." };
  if (form.get("confirm") !== "on") return { error: "Marque a confirmação para anular." };
  const r = await correctMatchTx(getDb() as AnyDb, id, { kind: "void" }, me.id, String(form.get("reason") ?? ""));
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  return { ok: `Partida anulada.${recalcText(r)}` };
}
