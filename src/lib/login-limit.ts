/**
 * Freio de tentativas de login. O Supabase limita por IP, mas quem chama o
 * Supabase é o servidor do site (todos saem do mesmo IP da Vercel), então o
 * limite de lá não separa um atacante dos outros jogadores. Aqui contamos
 * falhas por e-mail e por IP de quem acessa o site.
 */
import { and, eq, gt, inArray, lt, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { lookupHash } from "./crypto";
import type { AnyDb } from "./lobby-db";

export const LOGIN_WINDOW_MIN = 15;
/** Falhas seguidas no mesmo e-mail antes de travar (protege a conta). */
export const MAX_PER_EMAIL = 5;
/** Falhas vindas do mesmo IP (protege contra quem testa vários e-mails). */
export const MAX_PER_IP = 20;

type Who = { email: string; ip: string | null };

function keys({ email, ip }: Who) {
  return {
    email: lookupHash(`login-email:${email.trim().toLowerCase()}`),
    ip: ip ? lookupHash(`login-ip:${ip}`) : null,
  };
}

const since = sql`now() - make_interval(mins => ${LOGIN_WINDOW_MIN})`;

/** Pode tentar logar agora? */
export async function loginAllowed(db: AnyDb, who: Who): Promise<boolean> {
  const k = keys(who);
  const la = schema.loginAttempts;
  const rows = await db
    .select({ key: la.keyHash, n: sql<number>`count(*)::int` })
    .from(la)
    .where(
      and(
        inArray(la.keyHash, k.ip ? [k.email, k.ip] : [k.email]),
        gt(la.createdAt, since),
      ),
    )
    .groupBy(la.keyHash);
  const count = (key: string | null) =>
    Number(rows.find((r) => r.key === key)?.n ?? 0);
  return count(k.email) < MAX_PER_EMAIL && (!k.ip || count(k.ip) < MAX_PER_IP);
}

/** Registra uma falha e aproveita para limpar o que já passou de um dia. */
export async function recordLoginFailure(db: AnyDb, who: Who): Promise<void> {
  const k = keys(who);
  const la = schema.loginAttempts;
  await db
    .insert(la)
    .values([k.email, k.ip].filter(Boolean).map((keyHash) => ({ keyHash: keyHash! })));
  await db.delete(la).where(lt(la.createdAt, sql`now() - interval '1 day'`));
}

/** Login certo: zera as falhas daquele e-mail (as do IP continuam contando). */
export async function clearLoginFailures(db: AnyDb, email: string): Promise<void> {
  await db
    .delete(schema.loginAttempts)
    .where(eq(schema.loginAttempts.keyHash, keys({ email, ip: null }).email));
}

/** IP do visitante. Na Vercel, x-real-ip / x-forwarded-for são preenchidos por ela. */
export function clientIp(h: Headers): string | null {
  const ip =
    h.get("x-real-ip")?.trim() ||
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "";
  return ip && ip.length <= 64 ? ip : null;
}
