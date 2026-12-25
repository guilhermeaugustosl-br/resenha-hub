/**
 * Confirmação de e-mail no cadastro por convite.
 *
 * Ligada pela variável REQUIRE_EMAIL_CONFIRMATION=true. Fica desligada por
 * padrão porque o SMTP de fábrica do Supabase só entrega para quem é da equipe
 * do projeto: sem um SMTP próprio (ex.: Resend), ninguém receberia o link e
 * todo cadastro novo ficaria trancado.
 */
import { and, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { lookupHash } from "./crypto";
import type { AnyDb } from "./lobby-db";

export function emailConfirmationRequired(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return /^(1|true|on|sim)$/i.test(env.REQUIRE_EMAIL_CONFIRMATION?.trim() ?? "");
}

/** Para onde o link do e-mail leva: troca o código pela sessão e cai nas boas-vindas. */
export const CONFIRM_NEXT = "/bem-vindo";

/** Cookie só para lembrar, na tela "confirme seu e-mail", para onde mandamos. */
export const PENDING_EMAIL_COOKIE = "rh_pending_email";

/** "gui@gmail.com" -> "g***@g***.com" (para mostrar sem expor o endereço inteiro). */
export function maskEmail(email: string): string {
  const [user, domain = ""] = email.split("@");
  const dot = domain.lastIndexOf(".");
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : "";
  const hide = (s: string) => (s ? `${s[0]}***` : "***");
  return `${hide(user)}@${hide(host)}${tld}`;
}

// ---------------------------------------------------------------------------
// Freio de e-mails pedidos sem login (confirmação e troca de senha). O Supabase já
// limita (1 por minuto por e-mail e um teto por hora no projeto), mas quem chama é
// o servidor do site: sem contar por e-mail e por IP de quem pede, uma pessoa só
// gastaria o teto de todos.

export const RESEND_WINDOW_MIN = 15;
const MAX_RESEND_PER_EMAIL = 3;
const MAX_RESEND_PER_IP = 10;

export type EmailKind = "confirm" | "reset";

function resendKeys(kind: EmailKind, email: string, ip: string | null) {
  return {
    email: lookupHash(`${kind}-email:${email.trim().toLowerCase()}`),
    ip: ip ? lookupHash(`${kind}-ip:${ip}`) : null,
  };
}

/** Pode mandar mais um e-mail deste tipo agora? Se sim, já conta este. */
export async function takeResendSlot(
  db: AnyDb,
  email: string,
  ip: string | null,
  kind: EmailKind = "confirm",
): Promise<boolean> {
  const k = resendKeys(kind, email, ip);
  const la = schema.loginAttempts;
  const keys = k.ip ? [k.email, k.ip] : [k.email];
  const rows = await db
    .select({ key: la.keyHash, n: sql<number>`count(*)::int` })
    .from(la)
    .where(
      and(
        inArray(la.keyHash, keys),
        gt(la.createdAt, sql`now() - make_interval(mins => ${RESEND_WINDOW_MIN})`),
      ),
    )
    .groupBy(la.keyHash);
  const count = (key: string | null) => Number(rows.find((r) => r.key === key)?.n ?? 0);
  if (count(k.email) >= MAX_RESEND_PER_EMAIL) return false;
  if (k.ip && count(k.ip) >= MAX_RESEND_PER_IP) return false;
  await db.insert(la).values(keys.map((keyHash) => ({ keyHash })));
  return true;
}

// ---------------------------------------------------------------------------

export type PendingAccount = {
  inviteId: string;
  playerId: string;
  userId: string;
  email: string;
};

/**
 * Convite já usado por uma conta que ainda não confirmou o e-mail. Quem tem o
 * link pode refazer o cadastro (ex.: digitou o e-mail errado) sem gastar outro
 * convite. Convite revogado não volta.
 */
export async function pendingAccountForInvite(
  db: AnyDb,
  codeHash: string,
): Promise<PendingAccount | null> {
  const i = schema.invites;
  const p = schema.players;
  const rows = await db
    .select({ inviteId: i.id, playerId: p.id, userId: p.userId })
    .from(i)
    .innerJoin(p, eq(p.id, i.usedBy))
    .where(and(eq(i.codeHash, codeHash), isNotNull(i.usedAt), isNull(i.revokedAt)))
    .limit(1);
  const row = rows[0];
  if (!row?.userId) return null;
  const [u] = await unconfirmedUsers(db, [row.userId]);
  return u ? { ...row, userId: row.userId, email: u.email } : null;
}

/** Das contas pedidas, quais ainda não confirmaram o e-mail. */
export async function unconfirmedUsers(
  db: AnyDb,
  userIds: string[],
): Promise<{ id: string; email: string }[]> {
  if (!userIds.length) return [];
  const res = await db.execute(
    sql`select id::text as id, coalesce(email, '') as email from auth.users
        where email_confirmed_at is null
          and id in (${sql.join(userIds.map((id) => sql`${id}::uuid`), sql`, `)})`,
  );
  const rows = (Array.isArray(res) ? res : (res as { rows: unknown[] }).rows) as {
    id: string;
    email: string;
  }[];
  return rows;
}
