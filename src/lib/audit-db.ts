/** Consultas da tela /admin/auditoria (RH-BL-9). */
import { and, asc, desc, eq, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import * as schema from "@/db/schema";
import { PAGE_SIZE, type AuditFilters } from "./audit-view";
import type { AnyDb } from "./lobby-db";

const a = schema.auditLog;

export async function listAudit(db: AnyDb, f: AuditFilters) {
  const where: SQL[] = [];
  if (f.actor === "sistema") where.push(isNull(a.actorId));
  else if (f.actor) where.push(eq(a.actorId, f.actor));
  if (f.action) where.push(eq(a.action, f.action));
  if (f.entity)
    where.push(
      or(eq(a.entityId, f.entity), sql`${a.data}->>'playerId' = ${f.entity}`)!,
    );
  // Dias no horário de Brasília.
  if (f.from)
    where.push(
      sql`${a.createdAt} >= (${f.from}::date)::timestamp at time zone 'America/Sao_Paulo'`,
    );
  if (f.to)
    where.push(
      sql`${a.createdAt} < ((${f.to}::date + 1))::timestamp at time zone 'America/Sao_Paulo'`,
    );
  if (f.before) where.push(lt(a.id, f.before));
  const rows = await db
    .select({
      id: a.id,
      actorId: a.actorId,
      // Apelido atual se o jogador ainda existe; senão o guardado no registro.
      actorName: sql<string | null>`coalesce(${schema.players.nickname}, ${a.actorName})`,
      action: a.action,
      entity: a.entity,
      entityId: a.entityId,
      data: a.data,
      createdAt: a.createdAt,
    })
    .from(a)
    .leftJoin(schema.players, eq(schema.players.id, a.actorId))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(a.id))
    .limit(PAGE_SIZE + 1);
  return { items: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE };
}

/** Opções dos filtros: quem já aparece no registro e quais ações existem. */
export async function auditFilterOptions(db: AnyDb) {
  const [actors, actions] = await Promise.all([
    db
      .selectDistinct({
        id: a.actorId,
        nickname: sql<string>`coalesce(${schema.players.nickname}, ${a.actorName}, '?')`,
      })
      .from(a)
      .leftJoin(schema.players, eq(schema.players.id, a.actorId))
      .where(sql`${a.actorId} is not null`)
      .orderBy(asc(sql`2`)),
    db.selectDistinct({ action: a.action }).from(a).orderBy(asc(a.action)),
  ]);
  return {
    actors: actors.filter((r): r is { id: string; nickname: string } => !!r.id),
    actions: actions.map((r) => r.action),
  };
}

/**
 * Organizadores e admins cujo papel atual não tem registro de quem deu
 * (ex.: promovidos direto no banco antes da migração 0020). Registros antigos
 * do site guardavam o papel em data.role; os novos, em data.to.
 */
export async function rolesWithoutRecord(db: AnyDb) {
  const p = schema.players;
  return db
    .select({ id: p.id, nickname: p.nickname, role: p.role })
    .from(p)
    .where(
      and(
        sql`${p.role} <> 'member'`,
        eq(p.status, "active"),
        eq(p.isTest, false),
        sql`not exists (
          select 1 from audit_log l
          where l.entity = 'players' and l.entity_id = ${p.id}::text
            and l.action = 'player.role_set'
            and l.actor_id is not null
            and coalesce(l.data->>'to', l.data->>'role') = ${p.role}::text
        )`,
      ),
    )
    .orderBy(asc(sql`lower(${p.nickname})`));
}
