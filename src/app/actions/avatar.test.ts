/** Ações de foto de perfil com banco PGlite real; Storage e Steam dublados. */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import type { AnyDb } from "@/lib/lobby-db";
import { createTestDb } from "@/test/pglite";

const h = vi.hoisted(() => ({
  db: null as unknown,
  meId: "",
  stored: [] as { playerId: string; type: string; size: number }[],
  deleted: [] as (string | null)[],
  steam: null as string | null,
  steamCalls: 0,
}));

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
vi.mock("@/lib/avatar-server", () => ({
  storeAvatar: async (playerId: string, bytes: Uint8Array, type: string) => {
    h.stored.push({ playerId, type, size: bytes.length });
    return `https://abc.supabase.co/storage/v1/object/public/avatars/${playerId}/${h.stored.length}.${type.split("/")[1]}`;
  },
  deleteOwnAvatar: async (url: string | null) => void h.deleted.push(url),
  fetchSteamAvatar: async () => {
    h.steamCalls++;
    return h.steam;
  },
}));

const { uploadAvatar, applySteamAvatar, removeAvatar, updateProfile } = await import("./profile");

const STEAM_ID = "76561198000000001";
const STEAM_URL = `https://avatars.steamstatic.com/${"b".repeat(40)}_full.jpg`;
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3]);

const fileForm = (bytes: Uint8Array, type = "image/webp") => {
  const f = new FormData();
  f.set("avatar", new Blob([bytes as Uint8Array<ArrayBuffer>], { type }), "foto");
  return f;
};
const avatarOf = async () =>
  (await (h.db as AnyDb).select().from(schema.players).where(eq(schema.players.id, h.meId)))[0].avatarUrl;

beforeEach(async () => {
  h.db = (await createTestDb()).db;
  h.stored = [];
  h.deleted = [];
  h.steam = STEAM_URL;
  h.steamCalls = 0;
  const [p] = await (h.db as AnyDb).insert(schema.players).values({ nickname: "Sadzera" }).returning();
  h.meId = p.id;
}, 30_000);

describe("foto de perfil", () => {
  it("salva upload válido e apaga a foto anterior", async () => {
    expect(await uploadAvatar({}, fileForm(WEBP))).toEqual({ ok: "Foto atualizada." });
    const first = await avatarOf();
    expect(first).toMatch(/\/avatars\/.+\.webp$/);
    expect(h.stored).toEqual([{ playerId: h.meId, type: "image/webp", size: WEBP.length }]);

    await uploadAvatar({}, fileForm(WEBP));
    expect(h.deleted).toContain(first);
  });

  it("recusa arquivo que não é imagem, mesmo dizendo que é", async () => {
    const svg = new TextEncoder().encode("<svg onload=alert(1)>");
    expect((await uploadAvatar({}, fileForm(svg, "image/png"))).error).toMatch(/Formato/);
    expect(await avatarOf()).toBeNull();
    expect(h.stored).toHaveLength(0);
  });

  it("recusa foto grande e formulário vazio", async () => {
    const big = new Uint8Array(600 * 1024);
    big.set(WEBP);
    expect((await uploadAvatar({}, fileForm(big))).error).toMatch(/grande/);
    expect((await uploadAvatar({}, new FormData())).error).toMatch(/Escolha/);
  });

  it("foto da Steam exige SteamID e usa o que a Steam devolve", async () => {
    expect((await applySteamAvatar({}, new FormData())).error).toMatch(/SteamID64/);
    await (h.db as AnyDb).update(schema.players).set({ steamId64: STEAM_ID }).where(eq(schema.players.id, h.meId));
    expect((await applySteamAvatar({}, new FormData())).ok).toBeTruthy();
    expect(await avatarOf()).toBe(STEAM_URL);

    h.steam = null;
    expect((await applySteamAvatar({}, new FormData())).error).toMatch(/público/);
    expect(await avatarOf()).toBe(STEAM_URL);
  });

  it("remover volta para a inicial do nick", async () => {
    await uploadAvatar({}, fileForm(WEBP));
    const url = await avatarOf();
    expect((await removeAvatar({}, new FormData())).ok).toBeTruthy();
    expect(await avatarOf()).toBeNull();
    expect(h.deleted).toContain(url);
  });

  it("ao salvar o SteamID pela primeira vez, puxa a foto da Steam se não tiver foto", async () => {
    const f = new FormData();
    f.set("nickname", "Sadzera");
    f.set("steamId", STEAM_ID);
    expect((await updateProfile({}, f)).ok).toBeTruthy();
    expect(await avatarOf()).toBe(STEAM_URL);

    // Já tem foto: salvar de novo não troca nem chama a Steam.
    await uploadAvatar({}, fileForm(WEBP));
    const mine = await avatarOf();
    h.steamCalls = 0;
    f.set("steamId", "76561198000000002");
    await updateProfile({}, f);
    expect(await avatarOf()).toBe(mine);
    expect(h.steamCalls).toBe(0);
  });
});
