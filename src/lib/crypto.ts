import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Criptografia de segredos guardados no banco (ex.: senha do servidor de CS2).
 * AES-256-GCM; chave de 32 bytes em base64 na variável SECRETS_KEY.
 * Formato salvo: v1.<iv>.<tag>.<cifra>, tudo em base64url.
 */
function loadKey(raw = process.env.SECRETS_KEY): Buffer {
  if (!raw) throw new Error("SECRETS_KEY não configurada");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("SECRETS_KEY deve ter 32 bytes em base64");
  return key;
}

export function encryptSecret(plain: string, rawKey?: string): string {
  const key = loadKey(rawKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv, tag, enc].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

export function decryptSecret(payload: string, rawKey?: string): string {
  const key = loadKey(rawKey);
  const [version, iv, tag, enc] = payload.split(".");
  if (version !== "v1" || !iv || !tag || !enc) throw new Error("Formato de segredo inválido");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(enc, "base64url")), decipher.final()]).toString("utf8");
}

/** Códigos de convite: o link leva o código; o banco guarda só o hash. */
export function newInviteCode(): { code: string; hash: string } {
  const code = randomBytes(18).toString("base64url");
  return { code, hash: hashInviteCode(code) };
}

export function hashInviteCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}
