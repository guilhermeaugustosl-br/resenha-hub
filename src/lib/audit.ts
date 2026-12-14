/**
 * Registro de ações administrativas (audit_log), RH-BL-9.
 *
 * Regra: o registro entra na MESMA transação da ação. Se a ação falhar, não
 * sobra registro de algo que não aconteceu; se o registro falhar, a ação
 * volta atrás. As funções *Tx que já abrem transação própria viram savepoint
 * quando chamadas dentro de withAuditTx, então dá para reaproveitá-las.
 *
 * Mudança de papel (players.role) é registrada pelo próprio banco (gatilho da
 * migração 0020), inclusive quando alguém muda direto no Supabase.
 */
import { sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import type { AnyDb } from "./lobby-db";

export type AuditEntry = {
  actorId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  data?: Record<string, unknown>;
};

export async function auditTx(tx: AnyDb, e: AuditEntry | AuditEntry[]) {
  const rows = (Array.isArray(e) ? e : [e]).map((r) => ({
    actorId: r.actorId,
    action: r.action,
    entity: r.entity,
    entityId: r.entityId ?? null,
    data: r.data,
  }));
  if (rows.length) await tx.insert(schema.auditLog).values(rows);
}

/**
 * Roda `run` numa transação e, se `entry(resultado)` devolver um registro,
 * grava no audit_log antes do commit.
 */
export async function withAuditTx<R>(
  db: AnyDb,
  run: (tx: AnyDb) => Promise<R>,
  entry: (r: R) => AuditEntry | AuditEntry[] | null | undefined | false,
): Promise<R> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const r = await run(tx);
    const e = entry(r);
    if (e) await auditTx(tx, e);
    return r;
  });
}

/**
 * Diz ao gatilho de papel quem está agindo (vale só até o fim da transação).
 * Sem isso, a mudança é registrada como feita direto no banco.
 */
export async function setAuditActorTx(tx: AnyDb, actorId: string) {
  await tx.execute(sql`select set_config('resenha.actor_id', ${actorId}, true)`);
}
