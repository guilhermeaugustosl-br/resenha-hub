import { describe, expect, it } from "vitest";
import { feedbackLinks, safeExternalUrl } from "./feedback-links";

describe("safeExternalUrl", () => {
  it("aceita link https do Notion", () => {
    expect(safeExternalUrl(" https://resenha.notion.site/Ideias-123 ")).toBe("https://resenha.notion.site/Ideias-123");
    expect(safeExternalUrl("https://www.notion.so/form/abc?x=1")).toBe("https://www.notion.so/form/abc?x=1");
  });

  it("recusa vazio, http, javascript:, link interno e usuário na URL", () => {
    for (const bad of [undefined, "", "  ", "http://notion.so/x", "javascript:alert(1)", "/ajuda", "notion.so/x", "https://localhost/x", "https://a:b@notion.so/x"]) {
      expect(safeExternalUrl(bad), String(bad)).toBeNull();
    }
  });
});

describe("feedbackLinks", () => {
  it("sem variáveis, nenhum botão aparece", () => {
    expect(feedbackLinks({})).toEqual([]);
  });

  it("mostra só os links cadastrados, bug primeiro", () => {
    expect(feedbackLinks({ ideia: "https://x.notion.site/ideias" }).map((l) => l.key)).toEqual(["ideia"]);
    const both = feedbackLinks({ bug: "https://x.notion.site/bug", ideia: "https://x.notion.site/ideias" });
    expect(both.map((l) => [l.label, l.href])).toEqual([
      ["Reportar bug", "https://x.notion.site/bug"],
      ["Dar sugestão", "https://x.notion.site/ideias"],
    ]);
  });

  it("endereço inválido esconde o botão em vez de quebrar", () => {
    expect(feedbackLinks({ bug: "javascript:alert(1)", ideia: "nada" })).toEqual([]);
  });
});
