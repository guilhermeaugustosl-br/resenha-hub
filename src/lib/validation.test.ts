import { describe, expect, it } from "vitest";
import { fieldErrors, gcIdSchema, gcLevelSchema, inviteSchema, nicknameSchema, profileSchema, signupSchema, steamIdSchema } from "./validation";
import { hasRole } from "./permissions";

describe("nickname", () => {
  it("aceita nicks comuns", () => {
    for (const n of ["Gui", "s1mple", "Zé da Silva", "TT|Kng", "fall.en_2"]) {
      expect(nicknameSchema.safeParse(n).success).toBe(true);
    }
  });
  it("recusa curto, longo e caracteres estranhos", () => {
    for (const n of ["a", "x".repeat(25), "<script>", "nick😀"]) {
      expect(nicknameSchema.safeParse(n).success).toBe(false);
    }
  });
});

describe("steamId", () => {
  const id = "76561198000000001";
  it("vazio vira null", () => expect(steamIdSchema.parse("  ")).toBeNull());
  it("aceita ID puro", () => expect(steamIdSchema.parse(id)).toBe(id));
  it("extrai do link de perfil", () =>
    expect(steamIdSchema.parse(`https://steamcommunity.com/profiles/${id}/`)).toBe(id));
  it("recusa link /id/apelido e números errados", () => {
    expect(steamIdSchema.safeParse("https://steamcommunity.com/id/gui").success).toBe(false);
    expect(steamIdSchema.safeParse("12345").success).toBe(false);
  });
});

describe("cadastro", () => {
  const ok = { nickname: "Gui", email: " GUI@Exemplo.com ", password: "senhaforte123", confirm: "senhaforte123" };
  it("normaliza e-mail", () => expect(signupSchema.parse(ok).email).toBe("gui@exemplo.com"));
  it("exige senha de 10+", () => {
    const r = signupSchema.safeParse({ ...ok, password: "curta", confirm: "curta" });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).password).toMatch(/10/);
  });
  it("exige confirmação igual", () => {
    const r = signupSchema.safeParse({ ...ok, confirm: "outra-senha-123" });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).confirm).toBeDefined();
  });
});

describe("perfil e convite", () => {
  it("perfil sem Steam", () =>
    expect(profileSchema.parse({ nickname: "Gui", steamId: "" })).toEqual({ nickname: "Gui", steamId: null, gcId: null, gcLevel: null }));
  it("convite: papel e validade", () => {
    expect(inviteSchema.parse({ role: "organizer", days: "7" })).toEqual({ role: "organizer", days: 7, count: 1 });
    expect(inviteSchema.parse({ role: "member", days: "7", count: "40" }).count).toBe(40);
    expect(inviteSchema.safeParse({ role: "member", days: "7", count: "61" }).success).toBe(false);
    expect(inviteSchema.safeParse({ role: "member", days: "7", count: "0" }).success).toBe(false);
    expect(inviteSchema.safeParse({ role: "root", days: "7" }).success).toBe(false);
    expect(inviteSchema.safeParse({ role: "member", days: "90" }).success).toBe(false);
  });
});

describe("hierarquia", () => {
  it("admin > organizer > member", () => {
    expect(hasRole("admin", "organizer")).toBe(true);
    expect(hasRole("organizer", "organizer")).toBe(true);
    expect(hasRole("member", "organizer")).toBe(false);
    expect(hasRole("organizer", "admin")).toBe(false);
  });
});

import { lobbySchema, serverSchema } from "./validation";

describe("lobby e servidor", () => {
  it("lobby sem servidor e marcando que vai jogar", () =>
    expect(lobbySchema.parse({ format: "bo1", scheduledAt: "", serverId: "", iPlay: "on" })).toEqual({
      format: "bo1",
      scheduledAt: "",
      serverId: null,
      iPlay: true,
      practice: false,
    }));
  it("partida de treino é marcada pelo checkbox", () =>
    expect(lobbySchema.parse({ format: "bo1", scheduledAt: "", serverId: "", practice: "on" }).practice).toBe(true));
  it("checkbox desmarcado = não joga", () =>
    expect(lobbySchema.parse({ format: "bo3", scheduledAt: "", serverId: "" }).iPlay).toBe(false));
  it("recusa formato desconhecido", () =>
    expect(lobbySchema.safeParse({ format: "bo5", scheduledAt: "", serverId: "" }).success).toBe(false));
  it("servidor: host sem porta nem http", () => {
    expect(serverSchema.safeParse({ name: "Resenha #1", host: "123.45.67.89", port: "27015", password: "" }).success).toBe(true);
    expect(serverSchema.safeParse({ name: "Resenha #1", host: "http://x.com", port: "27015", password: "" }).success).toBe(false);
    expect(serverSchema.safeParse({ name: "Resenha #1", host: "1.2.3.4:27015", port: "27015", password: "" }).success).toBe(false);
  });
});

describe("Gamers Club no perfil", () => {
  it("aceita link ou número", () => {
    expect(gcIdSchema.parse("https://gamersclub.com.br/player/123456")).toBe("123456");
    expect(gcIdSchema.parse(" 987 ")).toBe("987");
    expect(gcIdSchema.parse("")).toBeNull();
    expect(gcIdSchema.safeParse("https://evil.com/player/1x").success).toBe(false);
  });
  it("level de 1 a 21", () => {
    expect(gcLevelSchema.parse("15")).toBe(15);
    expect(gcLevelSchema.parse("")).toBeNull();
    expect(gcLevelSchema.safeParse("22").success).toBe(false);
    expect(gcLevelSchema.safeParse("2.5").success).toBe(false);
  });
});
