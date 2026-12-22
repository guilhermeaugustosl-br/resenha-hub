import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { demoConfig, demoDownloadUrl, demoKey, demoUploadUrl, signDemo, validDemoLink } from "./demos";
import { buildMatchConfig } from "./matchzy";

describe("demos", () => {
  it("só liga com URL https e segredo", () => {
    expect(demoConfig({})).toBeNull();
    expect(demoConfig({ DEMO_BASE_URL: "http://x", DEMO_LINK_SECRET: "s" })).toBeNull();
    const on = { DEMO_BASE_URL: "https://d.example/", DEMO_LINK_SECRET: "s" };
    expect(demoUploadUrl(on)).toBe("https://d.example/upload");
    expect(demoUploadUrl({ ...on, NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co" })).toBe(
      "https://x.supabase.co/functions/v1/demo-upload",
    );
    expect(
      demoUploadUrl({ ...on, NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", DEMO_UPLOAD_URL: "https://u.example" }),
    ).toBe("https://u.example");
  });

  it("link assinado do jeito que o Worker confere", () => {
    const key = demoKey(12, 0);
    expect(key).toBe("partida-12/mapa-0.dem");
    const url = new URL(demoDownloadUrl(key, { base: "https://d.example", secret: "s" }, 1_000_000));
    expect(url.pathname).toBe(`/d/${key}`);
    const exp = Number(url.searchParams.get("exp"));
    expect(exp).toBe(1000 + 3600);
    expect(url.searchParams.get("sig")).toBe(
      createHmac("sha256", "s").update(`${key}:${exp}`).digest("base64url"),
    );
    expect(signDemo(key, exp, "outro")).not.toBe(url.searchParams.get("sig"));
  });

  it("config do MatchZy manda o upload só quando há Worker", () => {
    const base = {
      serverMatchId: 1,
      teamName: { A: "a", B: "b" },
      players: { A: {}, B: {} },
      maps: [{ slug: "de_dust2", teamAStartSide: null }],
      eventsUrl: "https://site/api/matchzy/events",
      token: "t",
    };
    expect(buildMatchConfig(base).cvars).not.toHaveProperty("matchzy_demo_upload_url");
    const c = buildMatchConfig({ ...base, demoUploadUrl: "https://d.example/upload" }).cvars;
    expect(c).toMatchObject({
      matchzy_demo_upload_url: "https://d.example/upload",
      matchzy_demo_upload_header_key: "X-Resenha-Token",
      matchzy_demo_upload_header_value: "t",
    });
  });
});

describe("demosForMatches (histórico do perfil)", () => {
  it("agrupa por partida, em ordem de mapa, e ignora as vencidas", async () => {
    const { createTestDb } = await import("@/test/pglite");
    const { demosForMatches, recordDemo, DEMO_RETENTION_DAYS } = await import("./demos");
    const schema = await import("@/db/schema");
    const { db } = (await createTestDb()) as unknown as { db: Parameters<typeof recordDemo>[0] };
    await recordDemo(db, { serverMatchId: 7, mapNumber: 1, objectKey: demoKey(7, 1), sizeBytes: 10 });
    await recordDemo(db, { serverMatchId: 7, mapNumber: 0, objectKey: demoKey(7, 0), sizeBytes: 10 });
    await recordDemo(db, { serverMatchId: 8, mapNumber: 0, objectKey: demoKey(8, 0), sizeBytes: 10 });
    const velha = new Date(Date.now() - (DEMO_RETENTION_DAYS + 1) * 86_400_000);
    await db.insert(schema.matchDemos).values({ serverMatchId: 9, mapNumber: 0, objectKey: demoKey(9, 0), sizeBytes: 1, createdAt: velha });

    const out = await demosForMatches(db, [7, 8, 9, 10]);
    expect(out.get(7)?.map((d) => d.mapNumber)).toEqual([0, 1]);
    expect(out.get(8)?.map((d) => d.objectKey)).toEqual([demoKey(8, 0)]);
    expect(out.has(9)).toBe(false);
    expect(out.has(10)).toBe(false);
    expect((await demosForMatches(db, [])).size).toBe(0);
  });
});

describe("validDemoLink", () => {
  it("aceita o link assinado e recusa o resto", () => {
    const now = 1_000_000;
    const key = demoKey(27, 0);
    const u = new URL(demoDownloadUrl(key, { base: "https://d.example", secret: "s" }, now));
    const exp = Number(u.searchParams.get("exp"));
    const sig = u.searchParams.get("sig")!;
    expect(validDemoLink(key, exp, sig, "s", now)).toBe(true);
    expect(validDemoLink(key, exp, sig, "outro", now)).toBe(false);
    expect(validDemoLink(key, exp, sig, "s", (exp + 1) * 1000)).toBe(false);
    expect(validDemoLink("../x", exp, sig, "s", now)).toBe(false);
  });
});
