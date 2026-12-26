import { afterEach, describe, expect, it, vi } from "vitest";
import {
  externalRanks,
  leetifyStatus,
  faceitLevelHex,
  parseFaceitPlayer,
  parseLeetifyProfile,
  premierColor,
} from "./external-ranks";

const STEAM = "76561198000000001";

describe("parseFaceitPlayer", () => {
  it("lê level, elo e link", () => {
    expect(
      parseFaceitPlayer({
        nickname: "Sadzera",
        faceit_url: "https://www.faceit.com/{lang}/players/Sadzera",
        games: { cs2: { skill_level: 8, faceit_elo: 1734, game_player_id: STEAM } },
      }),
    ).toEqual({ level: 8, elo: 1734, nickname: "Sadzera", url: "https://www.faceit.com/pt-br/players/Sadzera" });
  });
  it("ignora quem não tem CS2 ou dado estranho", () => {
    expect(parseFaceitPlayer({ nickname: "x", games: { csgo: { skill_level: 5 } } })).toBeNull();
    expect(parseFaceitPlayer({ games: { cs2: { skill_level: 42 } } })).toBeNull();
    expect(parseFaceitPlayer(null)).toBeNull();
    expect(parseFaceitPlayer("oops")).toBeNull();
  });
  it("não aceita link de outro domínio", () => {
    const r = parseFaceitPlayer({ nickname: "a b", faceit_url: "javascript:alert(1)", games: { cs2: { skill_level: 3 } } });
    expect(r?.url).toBe("https://www.faceit.com/pt-br/players/a%20b");
  });
});

describe("parseLeetifyProfile", () => {
  it("lê Premier e Faceit", () => {
    expect(parseLeetifyProfile({ ranks: { premier: 15234, faceit: 7, faceit_elo: 1450 } })).toEqual({
      premier: 15234,
      faceit: { level: 7, elo: 1450, nickname: null, url: null },
    });
  });
  it("sem Premier", () => {
    expect(parseLeetifyProfile({ ranks: { premier: null, faceit: null } })).toEqual({ premier: null, faceit: null });
    expect(parseLeetifyProfile({ ranks: { premier: 0 } })?.premier).toBeNull();
  });
});

describe("cores", () => {
  it("faixas", () => {
    expect(faceitLevelHex(1)).toBe("#EEEEEE");
    expect(faceitLevelHex(2)).toBe("#1CE400");
    expect(faceitLevelHex(7)).toBe("#FFC800");
    expect(faceitLevelHex(8)).toBe("#FF6309");
    expect(faceitLevelHex(10)).toBe("#FE1F00");
    expect(premierColor(4999)).toContain("zinc");
    expect(premierColor(30000)).toContain("amber");
  });
});

describe("externalRanks", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("sem SteamID não chama nada", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect((await externalRanks(null)).faceit).toBeNull();
    expect((await externalRanks("123")).premier).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it("sem chave da Faceit usa só o Leetify", async () => {
    vi.stubEnv("FACEIT_API_KEY", "");
    vi.stubEnv("LEETIFY_API_KEY", "chave-l");
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toContain("leetify");
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer chave-l");
      return Response.json({ ranks: { premier: 12000, faceit: 5, faceit_elo: 1100 } });
    });
    vi.stubGlobal("fetch", f);
    const r = await externalRanks(STEAM);
    expect(f).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ premier: 12000, faceitConfigured: false, leetify: "ok", faceit: { level: 5 } });
  });

  it("com chave usa a Faceit oficial e manda a chave só para ela", async () => {
    vi.stubEnv("LEETIFY_API_KEY", "chave-l");
    vi.stubEnv("FACEIT_API_KEY", "segredo");
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      const auth = new Headers(init?.headers).get("authorization");
      if (url.startsWith("https://open.faceit.com/")) {
        expect(url).toContain(`game_player_id=${STEAM}`);
        expect(auth).toBe("Bearer segredo");
        return Response.json({ nickname: "N", games: { cs2: { skill_level: 10, faceit_elo: 2400 } } });
      }
      expect(auth).toBe("Bearer chave-l");
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", f);
    const r = await externalRanks(STEAM);
    expect(r).toMatchObject({ faceit: { level: 10, elo: 2400 }, premier: null, leetify: "sem-conta", faceitConfigured: true });
  });

  it("erro de rede vira 'sem dado'", async () => {
    vi.stubEnv("FACEIT_API_KEY", "k");
    vi.stubEnv("LEETIFY_API_KEY", "l");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("timeout"); }));
    expect(await externalRanks(STEAM)).toEqual({ faceit: null, premier: null, leetify: "indisponivel", faceitConfigured: true });
  });

  it("sem chave do Leetify não consulta e não diz que falta conta", async () => {
    vi.stubEnv("FACEIT_API_KEY", "");
    vi.stubEnv("LEETIFY_API_KEY", "");
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect((await externalRanks(STEAM)).leetify).toBe("indisponivel");
    expect(f).not.toHaveBeenCalled();
  });

  it("chave recusada ou limite estourado não vira 'sem conta'", async () => {
    vi.stubEnv("FACEIT_API_KEY", "");
    vi.stubEnv("LEETIFY_API_KEY", "l");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const status of [401, 429, 500]) {
      vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status })));
      expect((await externalRanks(STEAM)).leetify).toBe("indisponivel");
    }
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it("situação da conta para o aviso de Meu perfil", async () => {
    vi.stubEnv("LEETIFY_API_KEY", "l");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    expect(await leetifyStatus(STEAM)).toBe("sem-conta");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id: null, ranks: { premier: null } })));
    expect(await leetifyStatus(STEAM)).toBe("sem-conta");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id: "abc", ranks: { premier: null } })));
    expect(await leetifyStatus(STEAM)).toBe("ok");
    expect(await leetifyStatus("123")).toBe("indisponivel");
  });

  it("com conta e sem pontuação no Premier", async () => {
    vi.stubEnv("FACEIT_API_KEY", "");
    vi.stubEnv("LEETIFY_API_KEY", "l");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ranks: { premier: null } })));
    expect(await externalRanks(STEAM)).toMatchObject({ premier: null, leetify: "ok" });
  });
});
