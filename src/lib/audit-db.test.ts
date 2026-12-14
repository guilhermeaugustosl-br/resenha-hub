/** Auditoria de ações de admin (RH-BL-8/9): gatilhos da migração 0020 e withAuditTx. */
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { setRoleTx } from "./admin-db";
import { auditTx, withAuditTx } from "./audit";
import type { AnyDb } from "./lobby-db";

let db: AnyDb;
let admin: string;
let player: string;

const logs = () =>
  db.select().from(schema.auditLog).orderBy(schema.auditLog.id);

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  const [a] = await db
    .insert(schema.players)
    .values({ nickname: "Chefe", role: "admin" })
    .returning({ id: schema.players.id });
  const [p] = await db
    .insert(schema.players)
    .values({ nickname: "Novato" })
    .returning({ id: schema.players.id });
  admin = a.id;
  player = p.id;
}, 30_000);

describe("auditoria de papéis", () => {
  it("jogador criado já como admin fica registrado (e membro não)", async () => {
    const rows = await logs();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: "player.role_set",
      entityId: admin,
      actorId: null,
      data: { from: null, to: "admin", nickname: "Chefe", direct: true },
    });
  });

  it("promoção pelo site registra quem fez, na mesma transação", async () => {
    expect(await setRoleTx(db, admin, player, "organizer")).toEqual({ ok: true });
    const last = (await logs()).at(-1)!;
    expect(last).toMatchObject({
      action: "player.role_set",
      entity: "players",
      entityId: player,
      actorId: admin,
      actorName: "Chefe",
      data: { from: "member", to: "organizer", nickname: "Novato" },
    });
    expect((last.data as Record<string, unknown>).direct).toBeUndefined();
  });

  it("o ator não vaza para a transação seguinte", async () => {
    await setRoleTx(db, admin, player, "organizer");
    await db
      .update(schema.players)
      .set({ role: "member" })
      .where(eq(schema.players.id, player));
    expect((await logs()).at(-1)).toMatchObject({
      actorId: null,
      data: { from: "organizer", to: "member", direct: true },
    });
  });

  it("mudança direto no banco (SQL Editor) também vira registro", async () => {
    await db.execute(sql`update players set role = 'admin' where id = ${player}`);
    expect((await logs()).at(-1)).toMatchObject({
      action: "player.role_set",
      entityId: player,
      actorId: null,
      data: { from: "member", to: "admin", direct: true },
    });
  });

  it("salvar o mesmo papel não gera registro", async () => {
    const before = (await logs()).length;
    await db
      .update(schema.players)
      .set({ role: "member" })
      .where(eq(schema.players.id, player));
    expect(await logs()).toHaveLength(before);
  });
});

describe("audit_log", () => {
  it("guarda o apelido do autor e não perde o registro se o jogador for excluído", async () => {
    await auditTx(db, { actorId: player, action: "teste", entity: "players" });
    await db.delete(schema.players).where(eq(schema.players.id, player));
    const last = (await logs()).at(-1)!;
    expect(last).toMatchObject({ action: "teste", actorId: null, actorName: "Novato" });
  });

  it("withAuditTx desfaz o registro se a ação falhar", async () => {
    const before = (await logs()).length;
    await expect(
      withAuditTx(
        db,
        async (tx) => {
          await auditTx(tx, { actorId: admin, action: "dentro", entity: "x" });
          throw new Error("falhou");
        },
        () => ({ actorId: admin, action: "depois", entity: "x" }),
      ),
    ).rejects.toThrow("falhou");
    expect(await logs()).toHaveLength(before);
  });

  it("withAuditTx só grava quando a ação deu certo", async () => {
    const before = (await logs()).length;
    await withAuditTx(
      db,
      async () => ({ ok: false }),
      (r) => r.ok && { actorId: admin, action: "nao", entity: "x" },
    );
    expect(await logs()).toHaveLength(before);
    await withAuditTx(
      db,
      async () => ({ ok: true }),
      (r) => r.ok && { actorId: admin, action: "sim", entity: "x", entityId: "1" },
    );
    expect((await logs()).at(-1)).toMatchObject({ action: "sim", actorName: "Chefe", entityId: "1" });
  });
});

describe("tela de auditoria", () => {
  it("lista com filtros e aponta papéis sem autor", async () => {
    const { listAudit, rolesWithoutRecord, auditFilterOptions } = await import("./audit-db");
    // Chefe entrou como admin sem autor: aparece como sem registro.
    expect((await rolesWithoutRecord(db)).map((r) => r.nickname)).toEqual(["Chefe"]);
    await setRoleTx(db, admin, player, "organizer");
    // Novato foi promovido pelo site: não aparece.
    expect((await rolesWithoutRecord(db)).map((r) => r.nickname)).toEqual(["Chefe"]);

    const all = await listAudit(db, {});
    expect(all.items).toHaveLength(2);
    const byChefe = await listAudit(db, { actor: admin });
    expect(byChefe.items.map((i) => i.actorName)).toEqual(["Chefe"]);
    const system = await listAudit(db, { actor: "sistema" });
    expect(system.items).toHaveLength(1);
    expect((await listAudit(db, { entity: player })).items).toHaveLength(1);
    expect((await listAudit(db, { action: "lobby.kicked" })).items).toHaveLength(0);
    expect((await listAudit(db, { from: "2000-01-01", to: "2999-12-31" })).items).toHaveLength(2);
    expect((await listAudit(db, { to: "2000-01-01" })).items).toHaveLength(0);
    expect((await listAudit(db, { before: all.items[0].id })).items).toHaveLength(1);
    const opts = await auditFilterOptions(db);
    expect(opts.actors).toEqual([{ id: admin, nickname: "Chefe" }]);
    expect(opts.actions).toEqual(["player.role_set"]);
  });
});
