/**
 * Faltas no banco (no-show e abandono). Não existe mais advertência nem
 * suspensão: cada falta tira pontos do Nível de Comprometimento, que desconta
 * do Rating. A tabela continua se chamando "penalties" (histórico antigo
 * preservado); falta nova entra como kind "warning", sem fim.
 * Nada é apagado: anular grava revokedAt e a falta para de contar.
 */
import { and, eq, isNull } from "drizzle-orm";
import * as schema from "@/db/schema";
import { lossOf } from "./commitment";
import { commitmentOfOne } from "./commitment-db";
import { DEFAULT_SETTINGS, type DisciplineSettings } from "./discipline";
import type { AnyDb } from "./lobby-db";
import { faltaText, faltaAnuladaText } from "./notifications";
import { notifyTx } from "./notifications-db";

export type FaltaReason = "no_show" | "abandon";

export async function getSettings(tx: AnyDb): Promise<DisciplineSettings> {
  const [row] = await tx.select().from(schema.communitySettings).where(eq(schema.communitySettings.id, 1)).limit(1);
  if (!row) return DEFAULT_SETTINGS;
  return { checkinWindowMinutes: row.checkinWindowMinutes, checkinLeadMinutes: row.checkinLeadMinutes };
}

export async function saveSettingsTx(db: AnyDb, actorId: string, s: DisciplineSettings) {
  const values = { checkinWindowMinutes: s.checkinWindowMinutes, checkinLeadMinutes: s.checkinLeadMinutes };
  await db
    .insert(schema.communitySettings)
    .values({ id: 1, ...values, updatedBy: actorId, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.communitySettings.id,
      set: { ...values, updatedBy: actorId, updatedAt: new Date() },
    });
}

type NovaFalta = {
  playerId: string;
  reason: FaltaReason;
  lobbyId?: string | null;
  note?: string | null;
  /** null = sistema (check-in perdido). */
  actorId: string | null;
  now?: Date;
};

/** Registra a falta, grava no log e avisa a pessoa de quanto caiu o comprometimento. */
export async function recordFaltaTx(tx: AnyDb, v: NovaFalta) {
  const now = v.now ?? new Date();
  const [row] = await tx
    .insert(schema.penalties)
    .values({
      playerId: v.playerId,
      kind: "warning",
      reason: v.reason,
      lobbyId: v.lobbyId ?? null,
      note: v.note || null,
      startsAt: now,
      endsAt: null,
      createdBy: v.actorId,
      createdAt: now,
    })
    .returning();
  await tx.insert(schema.auditLog).values({
    actorId: v.actorId,
    action: v.actorId ? "falta.registrada" : "falta.auto",
    entity: "penalties",
    entityId: row.id,
    data: { playerId: v.playerId, reason: v.reason, loss: lossOf(v.reason), lobbyId: v.lobbyId ?? null },
  });
  const c = await commitmentOfOne(tx, v.playerId);
  await notifyTx(tx, [{ playerId: v.playerId, ...faltaText({ reason: v.reason, score: c.score }) }]);
  return row;
}

/** Organizador registra uma falta à mão (ex.: abandonou a partida). */
export async function registerFaltaTx(db: AnyDb, v: NovaFalta) {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const [player] = await tx
      .select({ id: schema.players.id })
      .from(schema.players)
      .where(eq(schema.players.id, v.playerId))
      .for("update");
    if (!player) return null;
    // Um abandono por lobby: toque duplo ou dois organizadores não descontam duas vezes.
    if (v.reason === "abandon" && v.lobbyId) {
      const p = schema.penalties;
      const [dup] = await tx
        .select({ id: p.id })
        .from(p)
        .where(
          and(eq(p.playerId, v.playerId), eq(p.lobbyId, v.lobbyId), eq(p.reason, "abandon"), isNull(p.revokedAt)),
        )
        .limit(1);
      if (dup) return null;
    }
    return recordFaltaTx(tx, v);
  });
}

/** Anular: a falta continua no histórico, mas deixa de tirar pontos. */
export async function revokePenaltyTx(db: AnyDb, penaltyId: string, actorId: string, note: string | null) {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const p = schema.penalties;
    const [row] = await tx
      .update(p)
      .set({ revokedAt: new Date(), revokedBy: actorId, revokeNote: note || null })
      .where(and(eq(p.id, penaltyId), isNull(p.revokedAt)))
      .returning({ id: p.id, playerId: p.playerId });
    if (!row) return false;
    await tx.insert(schema.auditLog).values({
      actorId,
      action: "falta.anulada",
      entity: "penalties",
      entityId: row.id,
      data: { playerId: row.playerId, note: note || null },
    });
    const c = await commitmentOfOne(tx, row.playerId);
    await notifyTx(tx, [{ playerId: row.playerId, ...faltaAnuladaText(c.score) }]);
    return true;
  });
}
