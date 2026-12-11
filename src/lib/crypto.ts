import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/**
 * Criptografia de segredos guardados no banco (ex.: senha do servidor de CS2).
 * AES-256-GCM. SECRETS_KEY pode ser 32 bytes em base64 ou uma frase aleatória
 * de 32+ caracteres (vira chave via SHA-256).
 * Formato salvo: v1.<iv>.<tag>.<cifra>, tudo em base64url.
 */
function loadKey(raw = process.env.SECRETS_KEY): Buffer {
  if (!raw) throw new Error("SECRETS_KEY não configurada");
  const decoded = Buffer.from(raw, "base64");
  if (decoded.length === 32 && /^[A-Za-z0-9+/]{43}=$/.test(raw)) return decoded;
  if (raw.length >= 32)
    return createHash("sha256").update(raw, "utf8").digest();
  throw new Error("SECRETS_KEY precisa ter pelo menos 32 caracteres");
}

export function encryptSecret(plain: string, rawKey?: string): string {
  const key = loadKey(rawKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv, tag, enc]
    .map((p) => (typeof p === "string" ? p : p.toString("base64url")))
    .join(".");
}

export function decryptSecret(payload: string, rawKey?: string): string {
  const key = loadKey(rawKey);
  const [version, iv, tag, enc] = payload.split(".");
  if (version !== "v1" || !iv || !tag || !enc)
    throw new Error("Formato de segredo inválido");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(enc, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

/** Códigos de convite: o link leva o código; o banco guarda só o hash. */
export function newInviteCode(): { code: string; hash: string } {
  const code = randomBytes(18).toString("base64url");
  return { code, hash: hashInviteCode(code) };
}

export function hashInviteCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

/**
 * Token de uma partida no MatchZy: HMAC da SECRETS_KEY com o id numérico.
 * Vai no header das chamadas do servidor (config e eventos); não precisa ser
 * guardado e não serve para outra partida.
 */
export function matchToken(serverMatchId: number, rawKey?: string): string {
  return createHmac("sha256", loadKey(rawKey))
    .update(`matchzy:${serverMatchId}`)
    .digest("base64url");
}

/** Compara tokens sem vazar tempo. */
export function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Hash para procurar algo no banco sem guardar o valor (ex.: e-mail e IP no
 * limite de login). Usa HMAC com a SECRETS_KEY quando existe, para que IP e
 * e-mail não possam ser descobertos testando valores; sem ela, SHA-256.
 */
export function lookupHash(value: string, rawKey = process.env.SECRETS_KEY): string {
  let key: Buffer | null = null;
  try {
    key = rawKey ? loadKey(rawKey) : null;
  } catch {
    key = null;
  }
  return key
    ? createHmac("sha256", key).update(`lookup:${value}`).digest("base64url")
    : createHash("sha256").update(`lookup:${value}`).digest("base64url");
}
