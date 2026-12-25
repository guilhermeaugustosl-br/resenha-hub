import { describe, expect, it } from "vitest";
import { fieldErrors, inviteSchema, nicknameSchema, profileSchema, signupSchema, steamIdSchema } from "./validation";
import { hasRole } from "./permissions";

describe("nickname", () => {
  it("aceita nicks comuns", () => {
    for (const n of ["Gui", "s1mple", "Zé da Silva", "TT|Kng", "fall.en_2"]) {
      expect(nicknameSchema.safeParse(n).success).toBe(true);
    }
  });
  it("arruma espaço sobrando e caractere invisível", () =>
    expect(nicknameSchema.parse("  Zé   da\u200b Silva ")).toBe("Zé da Silva"));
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
  it("aceita com espaço no meio e os formatos do jogo", () => {
    expect(steamIdSchema.parse("7656 1198 0000 00001")).toBe(id);
    expect(steamIdSchema.parse("[U:1:39734273]")).toBe(id);
    expect(steamIdSchema.parse("STEAM_1:1:19867136")).toBe(id);
  });
  it("recusa link /id/apelido e números errados", () => {
    expect(steamIdSchema.safeParse("https://steamcommunity.com/id/gui").success).toBe(false);
    expect(steamIdSchema.safeParse("12345").success).toBe(false);
  });
});

describe("cadastro", () => {
  const ok = { nickname: "Gui", email: " GUI@Exemplo.com ", password: "senhaforte123", confirm: "senhaforte123" };
  it("normaliza e-mail", () => expect(signupSchema.parse(ok).email).toBe("gui@exemplo.com"));
  it("e-mail colado com lixo em volta", () =>
    expect(signupSchema.parse({ ...ok, email: "mailto:gui@ exemplo.com\u200b" }).email).toBe("gui@exemplo.com"));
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
    expect(profileSchema.parse({ nickname: "Gui", steamId: "" })).toEqual({ nickname: "Gui", steamId: null }));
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
  it("servidor: entende o endereço como o painel mostra", () => {
    const read = (host: string, password = "") => serverSchema.parse({ name: "Resenha #1", host, port: "27015", password });
    for (const host of ["1.2.3.4", " 1.2.3.4:27015 ", "http://1.2.3.4/", "connect 1.2.3.4:27015"])
      expect(read(host), host).toMatchObject({ host: "1.2.3.4", port: 27015, password: "" });
    expect(read("connect 1.2.3.4:27020; password abc")).toMatchObject({ host: "1.2.3.4", port: 27020, password: "abc" });
    // Senha digitada no campo vale mais que a colada.
    expect(read("connect 1.2.3.4:27020; password abc", "xyz").password).toBe("xyz");
  });
  it("servidor: recusa o que não é endereço", () => {
    expect(serverSchema.safeParse({ name: "Resenha #1", host: "123.45.67.89", port: "27015", password: "" }).success).toBe(true);
    for (const host of ["", "meu servidor", "1.2.3.4:99999", "1.2.3.4; quit"])
      expect(serverSchema.safeParse({ name: "Resenha #1", host, port: "27015", password: "" }).success, host).toBe(false);
  });
});
