"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { requireLobbyManager, requirePlayer } from "@/lib/auth";
import { parseLadder } from "@/lib/discipline";
import { checkInTx, extendCheckinTx, type AnyDb } from "@/lib/lobby-db";
import { applyManualPenaltyTx, revokePenaltyTx, saveSettingsTx, type ManualMode } from "@/lib/penalties-db";
import type { FormState } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idOf = (form: FormData, key: string) => {
  const v = String(form.get(key) ?? "");
  return UUID.test(v) ? v : null;
};
const textOf = (form: FormData, key: string, max = 300) => String(form.get(key) ?? "").trim().slice(0, max);

// ---------- Check-in ----------

/** "Estou pronto". */
export async function checkIn(form: FormData): Promise<void> {
  const me = await requirePlayer();
  const id = idOf(form, "id");
  if (!id) return;
  await checkInTx(getDb() as AnyDb, id, me.id);
  revalidatePath(`/lobbies/${id}`);
}

/** Organizador confirma por alguém (ex.: avisou no WhatsApp que está entrando). */
export async function checkInFor(form: FormData): Promise<void> {
  await requirePlayer("organizer");
  const id = idOf(form, "id");
  const playerId = idOf(form, "playerId");
  if (!id || !playerId) return;
  const me = await requireLobbyManager(id);
  if (!me) return;
  const r = await checkInTx(getDb() as AnyDb, id, playerId);
  if (r.ok) {
    await getDb().insert(schema.auditLog).values({
      actorId: me.id,
      action: "lobby.checkin_by_organizer",
      entity: "lobbies",
      entityId: id,
      data: { playerId },
    });
  }
  revalidatePath(`/lobbies/${id}`);
}

export async function extendCheckin(form: FormData): Promise<void> {
  await requirePlayer("organizer");
  const id = idOf(form, "id");
  if (!id) return;
  const me = await requireLobbyManager(id);
  if (!me) return;
  const r = await extendCheckinTx(getDb() as AnyDb, id);
  if (r.ok) {
    await getDb().insert(schema.auditLog).values({
      actorId: me.id,
      action: "lobby.checkin_extended",
      entity: "lobbies",
      entityId: id,
    });
  }
  revalidatePath(`/lobbies/${id}`);
}

// ---------- Punições ----------

const REASONS = ["no_show", "abandon", "behavior", "other"] as const;
type Reason = (typeof REASONS)[number];

function modeOf(form: FormData, reason: Reason): ManualMode | null {
  const mode = String(form.get("mode") ?? "ladder");
  if (mode === "warning") return { mode: "warning" };
  if (mode === "suspension") {
    const hours = Number(form.get("hours"));
    return Number.isInteger(hours) && hours >= 1 && hours <= 24 * 365 ? { mode: "suspension", hours } : null;
  }
  // A escada só faz sentido para falta (no-show/abandono).
  if (reason === "no_show" || reason === "abandon") return { mode: "ladder" };
  return { mode: "warning" };
}

export async function applyPenalty(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer("organizer");
  const playerId = idOf(form, "playerId");
  const reasonRaw = String(form.get("reason") ?? "");
  const reason = (REASONS as readonly string[]).includes(reasonRaw) ? (reasonRaw as Reason) : null;
  if (!playerId) return { fields: { playerId: "Escolha o jogador." } };
  if (!reason) return { fields: { reason: "Escolha o motivo." } };
  if (playerId === me.id) return { error: "Você não pode punir a si mesmo." };
  const mode = modeOf(form, reason);
  if (!mode) return { fields: { hours: "Informe as horas (1 a 8760)." } };
  const lobbyId = idOf(form, "lobbyId");
  const note = textOf(form, "note");
  const row = await applyManualPenaltyTx(getDb() as AnyDb, {
    playerId,
    reason,
    lobbyId,
    note,
    actorId: me.id,
    ...mode,
  });
  if (!row) return { error: "Não deu para registrar. Confira os dados." };
  revalidatePath("/admin/punicoes");
  if (lobbyId) revalidatePath(`/lobbies/${lobbyId}`);
  return { ok: row.kind === "warning" ? "Advertência registrada." : "Suspensão registrada." };
}

/** Atalho da página do lobby: "Registrar abandono" (segue a escada). */
export async function reportAbandon(form: FormData): Promise<void> {
  await requirePlayer("organizer");
  const lobbyId = idOf(form, "id");
  const playerId = idOf(form, "playerId");
  if (!lobbyId || !playerId) return;
  const me = await requireLobbyManager(lobbyId);
  if (!me || playerId === me.id) return;
  // Treino não gera falta.
  const [lobby] = await getDb()
    .select({ practice: schema.lobbies.practice })
    .from(schema.lobbies)
    .where(eq(schema.lobbies.id, lobbyId))
    .limit(1);
  if (!lobby || lobby.practice) return;
  await applyManualPenaltyTx(getDb() as AnyDb, {
    playerId,
    reason: "abandon",
    lobbyId,
    note: textOf(form, "note"),
    actorId: me.id,
    mode: "ladder",
  });
  revalidatePath(`/lobbies/${lobbyId}`);
  revalidatePath("/admin/punicoes");
}

export async function revokePenalty(form: FormData): Promise<void> {
  const me = await requirePlayer("organizer");
  const id = idOf(form, "penaltyId");
  if (!id) return;
  await revokePenaltyTx(getDb() as AnyDb, id, me.id, textOf(form, "note"));
  revalidatePath("/admin/punicoes");
}

export async function saveDisciplineSettings(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer("admin");
  const win = Number(form.get("checkinWindowMinutes"));
  const lead = Number(form.get("checkinLeadMinutes"));
  const days = Number(form.get("strikeWindowDays"));
  const ladder = parseLadder(String(form.get("ladderHours") ?? ""));
  const fields: Record<string, string> = {};
  if (!Number.isInteger(win) || win < 1 || win > 60) fields.checkinWindowMinutes = "De 1 a 60 minutos.";
  if (!Number.isInteger(lead) || lead < 0 || lead > 240) fields.checkinLeadMinutes = "De 0 a 240 minutos.";
  if (!Number.isInteger(days) || days < 1 || days > 365) fields.strikeWindowDays = "De 1 a 365 dias.";
  if (!ladder) fields.ladderHours = "Números em horas, separados por vírgula, sem diminuir (ex.: 0, 24, 72, 168).";
  if (Object.keys(fields).length || !ladder) return { fields };
  const settings = { checkinWindowMinutes: win, checkinLeadMinutes: lead, strikeWindowDays: days, ladderHours: ladder };
  await saveSettingsTx(getDb() as AnyDb, me.id, settings);
  await getDb().insert(schema.auditLog).values({
    actorId: me.id,
    action: "settings.discipline_saved",
    entity: "community_settings",
    entityId: "1",
    data: settings,
  });
  revalidatePath("/admin/punicoes");
  return { ok: "Regras salvas." };
}
