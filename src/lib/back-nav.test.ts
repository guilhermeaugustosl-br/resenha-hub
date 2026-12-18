import { describe, expect, it } from "vitest";
import { fallbackFor, nextStack, showBack } from "./back-nav";

describe("showBack", () => {
  it("esconde nas páginas do menu e de entrada", () => {
    for (const p of ["/", "/partidas", "/ranking", "/perfil", "/admin", "/login", "/convite/abc", "/admin/usuarios"]) {
      expect(showBack(p)).toBe(false);
    }
  });
  it("mostra nas páginas internas", () => {
    for (const p of ["/partidas/123", "/jogadores/x", "/lobbies/1", "/lobbies/novo", "/temporadas/2", "/admin/usuarios/9", "/rivalidades", "/ajuda/organizadores"]) {
      expect(showBack(p)).toBe(true);
    }
  });
});

describe("fallbackFor", () => {
  it("sobe uma pasta", () => {
    expect(fallbackFor("/partidas/123")).toBe("/partidas");
    expect(fallbackFor("/admin/usuarios/9")).toBe("/admin/usuarios");
    expect(fallbackFor("/rivalidades")).toBe("/");
  });
  it("perfil de jogador volta para o ranking", () => {
    expect(fallbackFor("/jogadores/abc")).toBe("/ranking");
  });
});

describe("nextStack", () => {
  it("partidas > partida > jogador > voltar > outro jogador", () => {
    let s = nextStack([], "/partidas", false);
    s = nextStack(s, "/partidas/1", false);
    s = nextStack(s, "/jogadores/a", false);
    expect(s).toEqual(["/partidas", "/partidas/1", "/jogadores/a"]);
    s = nextStack(s, "/partidas/1", true);
    expect(s).toEqual(["/partidas", "/partidas/1"]);
    s = nextStack(s, "/jogadores/b", false);
    expect(s).toEqual(["/partidas", "/partidas/1", "/jogadores/b"]);
  });
  it("link aberto direto não tem página anterior do site", () => {
    expect(nextStack([], "/partidas/1", false)).toEqual(["/partidas/1"]);
  });
  it("voltar até a página de entrada deixa só ela", () => {
    let s = nextStack([], "/partidas/1", false);
    s = nextStack(s, "/jogadores/a", false);
    s = nextStack(s, "/partidas/1", true);
    expect(s).toEqual(["/partidas/1"]);
  });
});
