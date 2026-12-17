/** Ação "Minhas funções" com banco PGlite real. */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import type { AnyDb } from "@/lib/lobby-db";
import { createTestDb } from "@/test/pglite";

const h = vi.hoisted(() => ({ db: null as unknown, meId: "" }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/db", async () => ({ getDb: () => h.db, schema: await import("@/db/schema") }));
vi.mock("@/lib/auth", () => ({
  requirePlayer: async () => {
    const db = h.db as AnyDb;
    const [p] = await db.select().from(schema.players).where(eq(schema.players.id, h.meId));
    return p;
  },
}));

const { updateCsRoles } = await import("./profile");

const form = (data: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(data)) f.set(k, v);
  return f;
};
const rolesOf = async (id: string) => {
  const [p] = await (h.db as AnyDb).select().from(schema.players).where(eq(schema.players.id, id));
  return { main: p.csRoleMain, alt: p.csRoleAlt };
};

let otherId = "";
beforeEach(async () => {
  h.db = (await createTestDb()).db;
  const db = h.db as AnyDb;
  const [me] = await db.insert(schema.players).values({ nickname: "Sadzera" }).returning();
  const [other] = await db
    .insert(schema.players)
    .values({ nickname: "Outro", csRoleMain: "entry", csRoleAlt: "rifler" })
    .returning();
  h.meId = me.id;
  otherId = other.id;
}, 30_000);

describe("Minhas funções", () => {
  it("salva principal e secundária no próprio perfil", async () => {
    expect(await updateCsRoles({}, form({ main: "awper", alt: "support" }))).toEqual({ ok: "Funções salvas." });
    expect(await rolesOf(h.meId)).toEqual({ main: "awper", alt: "support" });
  });

  it("aceita só a principal e permite alterar e limpar depois", async () => {
    await updateCsRoles({}, form({ main: "awper", alt: "support" }));
    await updateCsRoles({}, form({ main: "igl", alt: "" }));
    expect(await rolesOf(h.meId)).toEqual({ main: "igl", alt: null });
    expect((await updateCsRoles({}, form({ main: "", alt: "" }))).ok).toBe("Funções removidas.");
    expect(await rolesOf(h.meId)).toEqual({ main: null, alt: null });
  });

  it("recusa repetida, secundária sem principal e valor fora da lista", async () => {
    expect((await updateCsRoles({}, form({ main: "awper", alt: "awper" }))).fields?.alt).toMatch(/diferente/);
    expect((await updateCsRoles({}, form({ main: "", alt: "igl" }))).fields?.alt).toMatch(/principal/);
    expect((await updateCsRoles({}, form({ main: "sniper", alt: "" }))).fields?.main).toBeTruthy();
    expect(await rolesOf(h.meId)).toEqual({ main: null, alt: null });
  });

  it("não mexe nas funções de outra pessoa, mesmo mandando o id dela", async () => {
    await updateCsRoles({}, form({ main: "lurker", alt: "", playerId: otherId, id: otherId }));
    expect(await rolesOf(otherId)).toEqual({ main: "entry", alt: "rifler" });
    expect(await rolesOf(h.meId)).toEqual({ main: "lurker", alt: null });
  });
});
