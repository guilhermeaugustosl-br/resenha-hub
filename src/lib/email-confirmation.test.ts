import { describe, expect, it } from "vitest";
import { emailConfirmationRequired, maskEmail } from "./email-confirmation";

describe("confirmação de e-mail", () => {
  it("fica desligada até a variável ser ligada", () => {
    expect(emailConfirmationRequired({})).toBe(false);
    expect(emailConfirmationRequired({ REQUIRE_EMAIL_CONFIRMATION: "false" })).toBe(false);
    expect(emailConfirmationRequired({ REQUIRE_EMAIL_CONFIRMATION: "true" })).toBe(true);
    expect(emailConfirmationRequired({ REQUIRE_EMAIL_CONFIRMATION: " 1 " })).toBe(true);
  });

  it("esconde o e-mail na tela", () => {
    expect(maskEmail("gui@gmail.com")).toBe("g***@g***.com");
    expect(maskEmail("a@b.com.br")).toBe("a***@b***.br");
  });
});
