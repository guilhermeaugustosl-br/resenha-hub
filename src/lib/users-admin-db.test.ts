import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import type { AnyDb } from "./lobby-db";
import { canChangeRole, canManageUser, assignableRoles } from "./permissions";
import { countTestPlayers, getAdminUser, listAdminUsers } from "./users-admin-db";

let db: AnyDb;

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  const uid = "11111111-1111-4111-8111-111111111111";
  await db.execute(sql`insert into auth.users (id, email) values (${uid}, 'gui@exemplo.com')`);
  await db.insert(schema.players).values([
    { nickname: "Sadzera", role: "superadmin", userId: uid },
    { nickname: "Arauj0", role: "admin" },
    { nickname: "Novato" },
    { nickname: "Sumido", status: "deleted" },
    { nickname: "Bot_1", isTest: true },
  ]);
}, 30_000);

describe("aba Usuários (PGlite)", () => {
  it("lista reais não excluídos, com e-mail, busca e filtro por papel", async () => {
    const all = await listAdminUsers(db);
    expect(all.map((r) => r.nickname)).toEqual(["Arauj0", "Novato", "Sadzera"]);
    expect(all.find((r) => r.nickname === "Sadzera")?.email).toBe("gui@exemplo.com");
    expect((await listAdminUsers(db, { q: "gui@" })).map((r) => r.nickname)).toEqual(["Sadzera"]);
    expect((await listAdminUsers(db, { q: "nova" })).map((r) => r.nickname)).toEqual(["Novato"]);
    expect((await listAdminUsers(db, { role: "admin" })).map((r) => r.nickname)).toEqual(["Arauj0"]);
    expect(await countTestPlayers(db)).toBe(1);
    const novato = all.find((r) => r.nickname === "Novato")!;
    expect((await getAdminUser(db, novato.id))?.games).toBe(0);
  });
});

describe("hierarquia", () => {
  const sup = { id: "s", role: "superadmin" as const };
  const adm = { id: "a", role: "admin" as const };
  const org = { id: "o", role: "organizer" as const };
  const mem = { id: "m", role: "member" as const };
  it("quem mexe em quem", () => {
    expect(canManageUser(adm, mem)).toBe(true);
    expect(canManageUser(adm, org)).toBe(true);
    expect(canManageUser(adm, { id: "a2", role: "admin" })).toBe(false);
    expect(canManageUser(adm, sup)).toBe(false);
    expect(canManageUser(sup, adm)).toBe(true);
    expect(canManageUser(sup, { id: "s2", role: "superadmin" })).toBe(false);
    expect(canManageUser(sup, sup)).toBe(false);
    expect(canManageUser(org, mem)).toBe(false);
    expect(canChangeRole(adm, mem, "organizer")).toBe(true);
    expect(canChangeRole(adm, org, "admin")).toBe(false);
    expect(canChangeRole(sup, org, "admin")).toBe(true);
    expect(canChangeRole(sup, adm, "superadmin")).toBe(false);
    expect(assignableRoles("organizer")).toEqual([]);
  });
});
