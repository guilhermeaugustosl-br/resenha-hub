import { describe, expect, it } from "vitest";
import { feedbackLink, safeExternalUrl } from "./feedback-links";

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

describe("feedbackLink", () => {
  it("sem variável, o botão não aparece", () => {
    expect(feedbackLink(undefined)).toBeNull();
    expect(feedbackLink("")).toBeNull();
  });

  it("com o link do formulário, devolve o botão", () => {
    expect(feedbackLink("https://x.notion.site/form")).toEqual({
      href: "https://x.notion.site/form",
      label: "Enviar ideia ou reportar bug",
      short: "Ideia ou bug",
    });
  });

  it("endereço inválido esconde o botão em vez de quebrar", () => {
    expect(feedbackLink("javascript:alert(1)")).toBeNull();
  });
});
