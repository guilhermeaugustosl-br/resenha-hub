import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "E-mail inválido." }));

export const passwordSchema = z
  .string()
  .min(10, { error: "A senha precisa ter pelo menos 10 caracteres." })
  .max(72, { error: "A senha pode ter no máximo 72 caracteres." });

export const nicknameSchema = z
  .string()
  .trim()
  .min(2, { error: "O nick precisa ter pelo menos 2 caracteres." })
  .max(24, { error: "O nick pode ter no máximo 24 caracteres." })
  .regex(/^[\p{L}\p{N} ._\-|]+$/u, {
    error: "Use só letras, números, espaço e . _ - |",
  });

const STEAM_ID64 = /^7656119\d{10}$/;

/**
 * Aceita SteamID64 puro ou link de perfil steamcommunity.com/profiles/<id>.
 * Vazio vira null (campo opcional). Links /id/<apelido> não dão o ID sem a
 * API da Steam, então pedimos o número.
 */
export const steamIdSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const fromUrl = v.match(/steamcommunity\.com\/profiles\/(\d+)/i)?.[1];
    const id = fromUrl ?? v;
    if (!STEAM_ID64.test(id)) {
      ctx.addIssue({
        code: "custom",
        message: "Cole o SteamID64 (17 dígitos) ou o link steamcommunity.com/profiles/…",
      });
      return z.NEVER;
    }
    return id;
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { error: "Informe a senha." }),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const newPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((d) => d.password === d.confirm, {
    path: ["confirm"],
    error: "As senhas não conferem.",
  });

export const signupSchema = z
  .object({
    nickname: nicknameSchema,
    email: emailSchema,
    password: passwordSchema,
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, {
    path: ["confirm"],
    error: "As senhas não conferem.",
  });

export const profileSchema = z.object({
  nickname: nicknameSchema,
  steamId: steamIdSchema,
});

export const inviteSchema = z.object({
  role: z.enum(["member", "organizer", "admin"]),
  days: z.coerce.number().int().min(1).max(30),
  /** Quantos links de uma vez (o beta convida o grupo inteiro). */
  count: z.coerce.number().int().min(1).max(60).default(1),
});

/** Primeira mensagem de erro por campo, para mostrar no formulário. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_");
    out[key] ??= issue.message;
  }
  return out;
}

const optionalUuid = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.uuid({ error: "Opção inválida." }).nullable());

export const lobbySchema = z.object({
  format: z.enum(["bo1", "bo3"], { error: "Escolha MD1 ou MD3." }),
  scheduledAt: z.string().trim(),
  serverId: optionalUuid,
  iPlay: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
  /** Partida de treino: não conta para nota, ranking, temporada nem punições. */
  practice: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
});

/** "ts.exemplo.net" ou "1.2.3.4:9987", como a hospedagem mostra. Sem porta vale a padrão do TS. */
export const teamspeakServerSchema = z.object({
  address: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9.-]{3,253}(:\d{1,5})?$/, { error: "Use o endereço como aparece no painel, ex.: 123.45.67.89:9987." })
    .transform((v) => {
      const [host, port] = v.split(":");
      return { host, voicePort: Number(port ?? 9987) };
    })
    .refine((v) => v.voicePort >= 1 && v.voicePort <= 65535, { error: "Porta inválida." }),
  queryPort: z.coerce.number({ error: "Porta inválida." }).int().min(1, { error: "Porta inválida." }).max(65535, { error: "Porta inválida." }),
  login: z.string().trim().min(1, { error: "Diga o usuário." }).max(64),
  // Copiar do painel às vezes traz espaço junto.
  password: z.string().trim().min(1, { error: "Cole a senha de query." }).max(128),
});

export const serverSchema = z.object({
  name: z.string().trim().min(2, { error: "Dê um nome ao servidor." }).max(40),
  host: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9.-]{3,253}$/, { error: "Use o IP ou o domínio, sem porta e sem http." }),
  port: z.coerce.number().int().min(1).max(65535, { error: "Porta inválida." }),
  password: z.string().max(64),
});
