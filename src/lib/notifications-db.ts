/**
 * Avisos no banco. Só o servidor escreve; o navegador lê os próprios pelo
 * Supabase (RLS por player_id) e recebe os novos pelo Realtime.
 *
 * Avisos de jogadores sem conta (jogadores de teste) ou fora da comunidade
 * não são gravados.
 */
import { and, desc, eq, inArray, isNotNull, isNull, lt, ne, notInArray, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { playerAchievements } from "./achievements-db";
import type { AnyDb } from "./lobby-db";
import {
  achievementText,
  KEEP_DAYS,
  type NewNotification,
  type NotificationText,
} from "./notifications";

const n = schema.notifications;

/** Grava avisos (na transação de quem chamou, se houver). */
export async function notifyTx(tx: AnyDb, items: NewNotification[]): Promise<number> {
  if (!items.length) return 0;
  const ids = [...new Set(items.map((i) => i.playerId))];
  const p = schema.players;
  const ok = await tx
    .select({ id: p.id })
    .from(p)
    .where(and(inArray(p.id, ids), isNotNull(p.userId), eq(p.status, "active"), eq(p.isTest, false)));
  const allowed = new Set(ok.map((r) => r.id));
  const rows = items
    .filter((i) => allowed.has(i.playerId))
    .map((i) => ({
      playerId: i.playerId,
      kind: i.kind,
      title: i.title,
      body: i.body ?? null,
      href: i.href ?? null,
    }));
  if (rows.length) await tx.insert(n).values(rows);
  return rows.length;
}

/** O mesmo aviso para vários jogadores. */
export function notifyManyTx(tx: AnyDb, playerIds: string[], text: NotificationText) {
  return notifyTx(
    tx,
    playerIds.map((playerId) => ({ playerId, ...text })),
  );
}

/** Todos os membros ativos com conta, menos quem disparou o aviso. */
export async function notifyAllMembersTx(tx: AnyDb, except: string | string[], text: NotificationText) {
  const p = schema.players;
  const ex = Array.isArray(except) ? except : [except];
  const rows = await tx
    .select({ id: p.id })
    .from(p)
    .where(
      and(
        ex.length === 1 ? ne(p.id, ex[0]) : notInArray(p.id, ex),
        isNotNull(p.userId),
        eq(p.status, "active"),
        eq(p.isTest, false),
      ),
    );
  return notifyManyTx(
    tx,
    rows.map((r) => r.id),
    text,
  );
}

/** Quem está na lista de um lobby (confirmados e fila). */
export async function lobbyPlayerIds(tx: AnyDb, lobbyId: string): Promise<string[]> {
  const lp = schema.lobbyPlayers;
  const rows = await tx.select({ id: lp.playerId }).from(lp).where(eq(lp.lobbyId, lobbyId));
  return rows.map((r) => r.id);
}

export type NotificationRow = typeof n.$inferSelect;

export async function listNotifications(db: AnyDb, playerId: string, limit = 20): Promise<NotificationRow[]> {
  return db.select().from(n).where(eq(n.playerId, playerId)).orderBy(desc(n.createdAt), desc(n.id)).limit(limit);
}

export async function unreadCount(db: AnyDb, playerId: string): Promise<number> {
  const [row] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(n)
    .where(and(eq(n.playerId, playerId), isNull(n.readAt)));
  return Number(row?.c ?? 0);
}

/** Marca como lidos (todos, ou só os ids dados). Só mexe nos avisos do próprio jogador. */
export async function markReadTx(db: AnyDb, playerId: string, ids?: number[], now = new Date()) {
  if (ids && !ids.length) return 0;
  const r = await db
    .update(n)
    .set({ readAt: now })
    .where(and(eq(n.playerId, playerId), isNull(n.readAt), ids ? inArray(n.id, ids) : undefined))
    .returning({ id: n.id });
  return r.length;
}

/** Apaga avisos com mais de KEEP_DAYS dias (roda de vez em quando, ao abrir o sininho). */
export async function purgeOldTx(db: AnyDb, playerId: string, now = new Date()) {
  const before = new Date(now.getTime() - KEEP_DAYS * 86_400_000);
  await db.delete(n).where(and(eq(n.playerId, playerId), lt(n.createdAt, before)));
}

/**
 * Depois que a partida fecha: avisa quem ganhou conquista NESTA partida
 * (primeira vez). Roda fora da transação do encerramento; se falhar, só
 * perde o aviso, a conquista continua aparecendo no perfil.
 */
export async function notifyNewAchievements(db: AnyDb, matchId: string): Promise<number> {
  const [match] = await db
    .select({ finishedAt: schema.matches.finishedAt })
    .from(schema.matches)
    .where(eq(schema.matches.id, matchId))
    .limit(1);
  if (!match?.finishedAt) return 0;
  const at = match.finishedAt.getTime();
  const mp = schema.matchPlayers;
  const roster = await db.select({ id: mp.playerId }).from(mp).where(eq(mp.matchId, matchId));
  const items: NewNotification[] = [];
  for (const { id } of roster) {
    for (const a of await playerAchievements(db, id)) {
      if (a.earnedAt?.getTime() === at) items.push({ playerId: id, ...achievementText(a) });
    }
  }
  return notifyTx(db, items);
}
