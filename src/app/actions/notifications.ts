"use server";

import { getDb } from "@/db";
import { getCurrentPlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import {
  listNotifications,
  markReadTx,
  purgeOldTx,
  unreadCount,
} from "@/lib/notifications-db";

export type BellItem = {
  id: number;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  read: boolean;
  createdAt: string;
};

/** Últimos avisos do jogador logado (só os dele). */
export async function fetchNotifications(): Promise<{ items: BellItem[]; unread: number } | null> {
  const me = await getCurrentPlayer();
  if (!me) return null;
  const db = getDb() as AnyDb;
  await purgeOldTx(db, me.id);
  const [rows, unread] = await Promise.all([listNotifications(db, me.id, 20), unreadCount(db, me.id)]);
  return {
    unread,
    items: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      body: r.body,
      href: r.href,
      read: !!r.readAt,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

/** Marca como lidos: todos, ou um só (ao clicar no aviso). */
export async function markNotificationsRead(id?: number): Promise<void> {
  const me = await getCurrentPlayer();
  if (!me) return;
  if (id !== undefined && (!Number.isSafeInteger(id) || id < 1)) return;
  await markReadTx(getDb() as AnyDb, me.id, id === undefined ? undefined : [id]);
}
