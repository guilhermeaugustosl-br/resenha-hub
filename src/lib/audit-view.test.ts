import { describe, expect, it } from "vitest";
import { auditQuery, describeData, entityHref, parseAuditFilters } from "./audit-view";

const ID = "0b5c3a4e-1111-4222-8333-944455556666";

describe("filtros da auditoria", () => {
  it("aceita só valores no formato certo", () => {
    expect(
      parseAuditFilters({
        quem: ID,
        acao: "player.role_set",
        alvo: ID.toUpperCase(),
        de: "2026-12-01",
        ate: "2026-12-14",
        antes: "40",
      }),
    ).toEqual({
      actor: ID,
      action: "player.role_set",
      entity: ID,
      from: "2026-12-01",
      to: "2026-12-14",
      before: 40,
    });
    expect(
      parseAuditFilters({ quem: "x'; drop", acao: "DROP TABLE", de: "ontem", antes: "-1", alvo: "a b" }),
    ).toEqual({});
    expect(parseAuditFilters({ quem: "sistema" })).toEqual({ actor: "sistema" });
  });

  it("monta a query da próxima página", () => {
    expect(auditQuery({})).toBe("");
    expect(auditQuery({ action: "lobby.kicked", before: 10 })).toBe("?acao=lobby.kicked&antes=10");
  });
});

describe("resumo do registro", () => {
  it("mudança de papel em português, marcando a feita direto no banco", () => {
    expect(describeData("player.role_set", { from: "member", to: "admin", nickname: "X", direct: true })).toEqual({
      text: "X: de Jogador para Admin",
      direct: true,
    });
    expect(describeData("player.role_set", { role: "organizer" })).toEqual({
      text: "entrou como Organizador",
      direct: false,
    });
  });

  it("outros dados viram texto curto", () => {
    expect(describeData("lobby.kicked", { playerId: "abc" }).text).toBe("playerId: abc");
    expect(describeData("x", null)).toEqual({ text: null, direct: false });
  });

  it("link só para o que tem página", () => {
    expect(entityHref("lobbies", ID)).toBe(`/lobbies/${ID}`);
    expect(entityHref("game_servers", ID)).toBeNull();
    expect(entityHref("lobbies", "1")).toBeNull();
  });
});
