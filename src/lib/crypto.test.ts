import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, hashInviteCode, newInviteCode } from "./crypto";

const key = randomBytes(32).toString("base64");

describe("encryptSecret / decryptSecret", () => {
  it("ida e volta", () => {
    const enc = encryptSecret("senha-do-servidor", key);
    expect(enc).not.toContain("senha-do-servidor");
    expect(decryptSecret(enc, key)).toBe("senha-do-servidor");
  });

  it("gera cifras diferentes para o mesmo texto", () => {
    expect(encryptSecret("x", key)).not.toBe(encryptSecret("x", key));
  });

  it("recusa chave errada", () => {
    const enc = encryptSecret("x", key);
    expect(() => decryptSecret(enc, randomBytes(32).toString("base64"))).toThrow();
  });

  it("recusa conteúdo adulterado", () => {
    const parts = encryptSecret("abc", key).split(".");
    parts[3] = Buffer.from("zzz").toString("base64url");
    expect(() => decryptSecret(parts.join("."), key)).toThrow();
  });

  it("recusa chave curta", () => {
    expect(() => encryptSecret("x", "curta")).toThrow();
  });

  it("aceita frase longa como chave", () => {
    const frase = "resenha-hub-chave-secreta-bem-comprida-123";
    expect(decryptSecret(encryptSecret("abc", frase), frase)).toBe("abc");
  });
});

describe("convites", () => {
  it("o hash confere com o código e não o revela", () => {
    const { code, hash } = newInviteCode();
    expect(hashInviteCode(code)).toBe(hash);
    expect(hash).not.toContain(code);
    expect(code.length).toBeGreaterThanOrEqual(24);
  });
});
