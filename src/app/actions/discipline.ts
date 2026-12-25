"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { withAuditTx } from "@/lib/audit";
import { requireLobbyManager, requirePlayer } from "@/lib/auth";
import { checkInAllTx, checkInTx, extendCheckinTx, type AnyDb } from "@/lib/lobby-db";
import { registerFaltaTx, revokePenaltyTx, saveSettingsTx } from "@/lib/penalties-db";
import { recado, recadoErro } from "@/lib/recado";
import type { FormState } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idOf = (form: FormData, key: string) => {
  const v = String(form.get(key) ?? "");
  return UUID.test(v) ? v : null;
};
const textOf = (form: FormData, key: string, max = 300) => String(form.get(key) ?? "").trim().slice(0, max);

// ---------- Check-in ----------

/** "Estou pronto". Devolve a mensagem de erro para o jogador ver (RH-BL-2). */
export async function checkIn(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer();
  const id = idOf(form, "id");
  if (!id) return { error: "Lobby inválido. Recarregue a página." };
  try {
    const r = await checkInTx(getDb() as AnyDb, id, me.id);
    revalidatePath(`/lobbies/${id}`);
    return r.ok ? { ok: "Presença confirmada." } : { error: r.error };
  } catch (e) {
    console.error("checkIn falhou", e);
    return { error: "Não deu para confirmar agora (servidor ocupado). Toque de novo em alguns segundos." };
  }
}

/** Organizador confirma por alguém (ex.: avisou no WhatsApp que está entrando). */
export async function checkInFor(form: FormData): Promise<void> {
  await requirePlayer("organizer");
  const id = idOf(form, "id");
  const playerId = idOf(form, "playerId");
  if (!id || !playerId) return;
  const me = await requireLobbyManager(id);
  if (!me) return;
  // O audit_log (lobby.checkin_by_organizer) é gravado dentro da transação.
  const r = await checkInTx(getDb() as AnyDb, id, playerId, new Date(), me.id);
  if (r.ok) await recado("Presença confirmada");
  else await recadoErro(r.error);
  revalidatePath(`/lobbies/${id}`);
}

/**
 * "Confirmar todos" (RH-BL-3): o organizador confirma de uma vez quem falta.
 * O audit_log (lobby.checkin_all_by_organizer, com a lista) fica na transação.
 */
export async function checkInAll(_prev: FormState, form: FormData): Promise<FormState> {
  await requirePlayer("organizer");
  const id = idOf(form, "id");
  if (!id) return { error: "Lobby inválido. Recarregue a página." };
  const me = await requireLobbyManager(id);
  if (!me) return { error: "Só o organizador do lobby (ou um admin) pode confirmar por todos." };
  try {
    const r = await checkInAllTx(getDb() as AnyDb, id, me.id);
    revalidatePath(`/lobbies/${id}`);
    if (!r.ok) return { error: r.error };
    return { ok: r.confirmed.length === 1 ? "1 jogador confirmado." : `${r.confirmed.length} jogadores confirmados.` };
  } catch (e) {
    console.error("checkInAll falhou", e);
    return { error: "Não deu para confirmar agora (servidor ocupado). Tente de novo em alguns segundos." };
  }
}

export async function extendCheckin(form: FormData): Promise<void> {
  await requirePlayer("organizer");
  const id = idOf(form, "id");
  if (!id) return;
  const me = await requireLobbyManager(id);
  if (!me) return;
  const r = await withAuditTx(
    getDb() as AnyDb,
    (tx) => extendCheckinTx(tx, id),
    (r) =>
      r.ok && {
        actorId: me.id,
        action: "lobby.checkin_extended",
        entity: "lobbies",
        entityId: id,
      },
  );
  if (r.ok) await recado("Prazo renovado", { texto: "Quem falta confirmar ganhou mais tempo." });
  else await recadoErro(r.error);
  revalidatePath(`/lobbies/${id}`);
}

// ---------- Faltas (Nível de Comprometimento) ----------

const REASONS = ["no_show", "abandon"] as const;
type Reason = (typeof REASONS)[number];

/** Organizador registra uma falta à mão (tira pontos do comprometimento). */
export async function registerFalta(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer("organizer");
  const playerId = idOf(form, "playerId");
  const reasonRaw = String(form.get("reason") ?? "");
  const reason = (REASONS as readonly string[]).includes(reasonRaw) ? (reasonRaw as Reason) : null;
  if (!playerId) return { fields: { playerId: "Escolha o jogador." } };
  if (!reason) return { fields: { reason: "Escolha o motivo." } };
  if (playerId === me.id) return { error: "Você não pode registrar falta para si mesmo." };
  const lobbyId = idOf(form, "lobbyId");
  const row = await registerFaltaTx(getDb() as AnyDb, {
    playerId,
    reason,
    lobbyId,
    note: textOf(form, "note"),
    actorId: me.id,
  });
  if (!row) return { error: "Não deu para registrar. Confira os dados." };
  revalidatePath("/admin/comprometimento");
  if (lobbyId) revalidatePath(`/lobbies/${lobbyId}`);
  return { ok: "Falta registrada." };
}

/** Atalho da página do lobby: "Registrar abandono". */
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
  const falta = await registerFaltaTx(getDb() as AnyDb, {
    playerId,
    reason: "abandon",
    lobbyId,
    note: textOf(form, "note"),
    actorId: me.id,
  });
  if (falta) await recado("Abandono registrado");
  else await recadoErro("Confira o jogador e tente de novo.");
  revalidatePath(`/lobbies/${lobbyId}`);
  revalidatePath("/admin/comprometimento");
}

/** Anular falta (ex.: avisou antes, caiu a internet). */
export async function revokePenalty(form: FormData): Promise<void> {
  const me = await requirePlayer("organizer");
  const id = idOf(form, "penaltyId");
  if (!id) return;
  if (await revokePenaltyTx(getDb() as AnyDb, id, me.id, textOf(form, "note"))) await recado("Falta anulada");
  else await recadoErro("Essa falta já tinha sido anulada.");
  revalidatePath("/admin/comprometimento");
}

export async function saveDisciplineSettings(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer("admin");
  const win = Number(form.get("checkinWindowMinutes"));
  const lead = Number(form.get("checkinLeadMinutes"));
  const fields: Record<string, string> = {};
  if (!Number.isInteger(win) || win < 1 || win > 60) fields.checkinWindowMinutes = "De 1 a 60 minutos.";
  if (!Number.isInteger(lead) || lead < 0 || lead > 240) fields.checkinLeadMinutes = "De 0 a 240 minutos.";
  if (Object.keys(fields).length) return { fields };
  const settings = { checkinWindowMinutes: win, checkinLeadMinutes: lead };
  await withAuditTx(
    getDb() as AnyDb,
    (tx) => saveSettingsTx(tx, me.id, settings),
    () => ({
      actorId: me.id,
      action: "settings.checkin_saved",
      entity: "community_settings",
      entityId: "1",
      data: settings,
    }),
  );
  revalidatePath("/admin/comprometimento");
  return { ok: "Regras salvas." };
}
