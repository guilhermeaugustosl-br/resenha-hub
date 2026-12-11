/**
 * Punições no banco: escada automática por falta (no-show/abandono),
 * advertência/suspensão manual e perdão. Nada é apagado; perdão grava revokedAt.
 */
import { and, desc, eq, gt, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { DEFAULT_SETTINGS, nextPenalty, STRIKE_REASONS, type DisciplineSettings } from "./discipline";
import type { AnyDb } from "./lobby-db";
import { penaltyText, revokedText } from "./notifications";
import { notifyTx } from "./notifications-db";

type Penalty = typeof schema.penalties.$inferSelect;
type Reason = Penalty["reason"];
const HOUR = 3_600_000;

export async function getSettings(tx: AnyDb): Promise<DisciplineSettings> {
  const [row] = await tx.select().from(schema.communitySettings).where(eq(schema.communitySettings.id, 1)).limit(1);
  if (!row) return DEFAULT_SETTINGS;
  return {
    checkinWindowMinutes: row.checkinWindowMinutes,
    checkinLeadMinutes: row.checkinLeadMinutes,
    strikeWindowDays: row.strikeWindowDays,
    ladderHours: row.ladderHours.length ? row.ladderHours : DEFAULT_SETTINGS.ladderHours,
  };
}

export async function saveSettingsTx(db: AnyDb, actorId: string, s: DisciplineSettings) {
  await db
    .insert(schema.communitySettings)
    .values({ id: 1, ...s, updatedBy: actorId, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.communitySettings.id,
      set: { ...s, updatedBy: actorId, updatedAt: new Date() },
    });
}

/** Suspensões valendo agora (não perdoadas e dentro do período). */
export async function activeSuspensions(tx: AnyDb, playerIds: string[], now = new Date()): Promise<Penalty[]> {
  if (!playerIds.length) return [];
  const p = schema.penalties;
  return tx
    .select()
    .from(p)
    .where(
      and(
        inArray(p.playerId, playerIds),
        eq(p.kind, "suspension"),
        isNull(p.revokedAt),
        lte(p.startsAt, now),
        gt(p.endsAt, now),
      ),
    )
    .orderBy(desc(p.endsAt));
}

export async function activeSuspension(tx: AnyDb, playerId: string, now = new Date()): Promise<Penalty | null> {
  return (await activeSuspensions(tx, [playerId], now))[0] ?? null;
}

/** Faltas que contam para a escada (no-show e abandono, não perdoadas, dentro da janela). */
export async function strikeCount(tx: AnyDb, playerId: string, windowDays: number, now = new Date()) {
  const p = schema.penalties;
  const since = new Date(now.getTime() - windowDays * 24 * HOUR);
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(p)
    .where(
      and(eq(p.playerId, playerId), inArray(p.reason, [...STRIKE_REASONS]), isNull(p.revokedAt), gte(p.createdAt, since)),
    );
  return Number(row?.n ?? 0);
}

type NewPenalty = {
  playerId: string;
  reason: Reason;
  lobbyId?: string | null;
  note?: string | null;
  /** null = sistema. */
  actorId: string | null;
  now?: Date;
};

async function insertPenalty(
  tx: AnyDb,
  v: NewPenalty,
  kind: "warning" | "suspension",
  hours: number,
  startsAt?: Date,
) {
  const now = v.now ?? new Date();
  const start = startsAt ?? now;
  const [row] = await tx
    .insert(schema.penalties)
    .values({
      playerId: v.playerId,
      kind,
      reason: v.reason,
      lobbyId: v.lobbyId ?? null,
      note: v.note || null,
      startsAt: start,
      endsAt: kind === "suspension" ? new Date(start.getTime() + hours * HOUR) : null,
      createdBy: v.actorId,
      createdAt: now,
    })
    .returning();
  await tx.insert(schema.auditLog).values({
    actorId: v.actorId,
    action: v.actorId ? "penalty.applied" : "penalty.auto",
    entity: "penalties",
    entityId: row.id,
    data: { playerId: v.playerId, kind, reason: v.reason, hours, lobbyId: v.lobbyId ?? null },
  });
  await notifyTx(tx, [
    {
      playerId: v.playerId,
      ...penaltyText({ kind, reason: v.reason, startsAt: row.startsAt, endsAt: row.endsAt, now }),
    },
  ]);
  return row;
}

/** Falta (no-show/abandono): aplica o próximo degrau da escada. */
export async function applyStrikeTx(tx: AnyDb, v: NewPenalty & { settings?: DisciplineSettings }) {
  const s = v.settings ?? (await getSettings(tx));
  const now = v.now ?? new Date();
  const before = await strikeCount(tx, v.playerId, s.strikeWindowDays, now);
  const step = nextPenalty(before, s.ladderHours);
  if (step.kind === "warning") return insertPenalty(tx, { ...v, now }, "warning", 0);
  // Se já está suspenso, a nova suspensão começa quando a atual acabar.
  const p = schema.penalties;
  const [last] = await tx
    .select({ endsAt: p.endsAt })
    .from(p)
    .where(and(eq(p.playerId, v.playerId), eq(p.kind, "suspension"), isNull(p.revokedAt), gt(p.endsAt, now)))
    .orderBy(desc(p.endsAt))
    .limit(1);
  const start = last?.endsAt ?? now;
  return insertPenalty(tx, { ...v, now }, "suspension", step.hours, start);
}

export type ManualMode = { mode: "ladder" } | { mode: "warning" } | { mode: "suspension"; hours: number };

/** Organizador/admin registra uma punição. */
export async function applyManualPenaltyTx(db: AnyDb, v: NewPenalty & ManualMode) {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const [player] = await tx.select({ id: schema.players.id }).from(schema.players).where(eq(schema.players.id, v.playerId));
    if (!player) return null;
    if (v.mode === "ladder") return applyStrikeTx(tx, v);
    if (v.mode === "warning") return insertPenalty(tx, v, "warning", 0);
    if (!Number.isInteger(v.hours) || v.hours < 1 || v.hours > 24 * 365) return null;
    return insertPenalty(tx, v, "suspension", v.hours);
  });
}

/** Perdoar: a punição continua no histórico, mas deixa de valer e de contar. */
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
      action: "penalty.revoked",
      entity: "penalties",
      entityId: row.id,
      data: { playerId: row.playerId, note: note || null },
    });
    await notifyTx(tx, [{ playerId: row.playerId, ...revokedText() }]);
    return true;
  });
}
