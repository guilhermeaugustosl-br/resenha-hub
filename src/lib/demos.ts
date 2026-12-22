import { createHmac, timingSafeEqual } from "node:crypto";
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import * as schema from "@/db/schema";
import type { AnyDb } from "./lobby-db";

/**
 * Demos das partidas. O MatchZy manda o arquivo para a Edge Function
 * demo-upload do Supabase, que grava no R2 e avisa o site em
 * /api/matchzy/demo. O download também passa pelo Worker, com link assinado
 * pelo site (DEMO_LINK_SECRET, o mesmo segredo nos dois lados) e que expira.
 *
 * Sem DEMO_BASE_URL e DEMO_LINK_SECRET cadastradas, nada disso liga.
 */
export const DEMO_RETENTION_DAYS = 15;
const LINK_TTL_SECONDS = 60 * 60;

type Env = Record<string, string | undefined>;

export function demoConfig(env: Env = process.env) {
  const base = env.DEMO_BASE_URL?.trim().replace(/\/+$/, "");
  const secret = env.DEMO_LINK_SECRET?.trim();
  return base && secret && /^https:\/\//.test(base) ? { base, secret } : null;
}

/**
 * URL que vai no matchzy_demo_upload_url (null = demos desligadas).
 * Padrão: a Edge Function demo-upload do Supabase (supabase/functions), que
 * aceita arquivo de qualquer tamanho. O Worker grátis recusa acima de 100 MB
 * e uma partida inteira passa disso (a 27 deu 288 MB). DEMO_UPLOAD_URL troca.
 */
export function demoUploadUrl(env: Env = process.env): string | null {
  const c = demoConfig(env);
  if (!c) return null;
  const custom = env.DEMO_UPLOAD_URL?.trim();
  if (custom && /^https:\/\//.test(custom)) return custom;
  const supabase = env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  return supabase && /^https:\/\//.test(supabase)
    ? `${supabase}/functions/v1/demo-upload`
    : `${c.base}/upload`;
}

/** Chave do objeto no R2 (o Worker usa a mesma regra). */
export function demoKey(serverMatchId: number, mapNumber: number): string {
  return `partida-${serverMatchId}/mapa-${mapNumber}.dem`;
}

/** Assinatura igual à do Worker: HMAC-SHA256 de "chave:expira", base64url. */
export function signDemo(key: string, exp: number, secret: string): string {
  return createHmac("sha256", secret).update(`${key}:${exp}`).digest("base64url");
}

/** Confere um link de download (o Worker pergunta ao site, que tem o segredo). */
export function validDemoLink(
  key: string,
  exp: number,
  sig: string,
  secret: string,
  now = Date.now(),
): boolean {
  if (!/^partida-\d+\/mapa-\d\.dem$/.test(key) || !(exp > now / 1000)) return false;
  const a = Buffer.from(signDemo(key, exp, secret));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function demoDownloadUrl(
  key: string,
  cfg: { base: string; secret: string },
  now = Date.now(),
): string {
  const exp = Math.floor(now / 1000) + LINK_TTL_SECONDS;
  const q = new URLSearchParams({ exp: String(exp), sig: signDemo(key, exp, cfg.secret) });
  return `${cfg.base}/d/${key}?${q}`;
}

export async function recordDemo(
  db: AnyDb,
  d: { serverMatchId: number; mapNumber: number; objectKey: string; sizeBytes: number },
) {
  await db
    .insert(schema.matchDemos)
    .values(d)
    .onConflictDoUpdate({
      target: [schema.matchDemos.serverMatchId, schema.matchDemos.mapNumber],
      set: { objectKey: d.objectKey, sizeBytes: d.sizeBytes, createdAt: new Date() },
    });
}

/** Demos ainda guardadas (dentro do prazo), por mapa. */
export async function demosForMatch(db: AnyDb, serverMatchId: number, now = new Date()) {
  const t = schema.matchDemos;
  const since = new Date(now.getTime() - DEMO_RETENTION_DAYS * 86_400_000);
  return db
    .select({ mapNumber: t.mapNumber, objectKey: t.objectKey, sizeBytes: t.sizeBytes, createdAt: t.createdAt })
    .from(t)
    .where(and(eq(t.serverMatchId, serverMatchId), gt(t.createdAt, since)))
    .orderBy(asc(t.mapNumber));
}

/** Demos ainda guardadas de várias partidas de uma vez (histórico do perfil). */
export async function demosForMatches(db: AnyDb, serverMatchIds: number[], now = new Date()) {
  const out = new Map<number, { mapNumber: number; objectKey: string }[]>();
  if (!serverMatchIds.length) return out;
  const t = schema.matchDemos;
  const since = new Date(now.getTime() - DEMO_RETENTION_DAYS * 86_400_000);
  const rows = await db
    .select({ serverMatchId: t.serverMatchId, mapNumber: t.mapNumber, objectKey: t.objectKey })
    .from(t)
    .where(and(inArray(t.serverMatchId, serverMatchIds), gt(t.createdAt, since)))
    .orderBy(asc(t.serverMatchId), asc(t.mapNumber));
  for (const r of rows) {
    const list = out.get(r.serverMatchId) ?? [];
    list.push({ mapNumber: r.mapNumber, objectKey: r.objectKey });
    out.set(r.serverMatchId, list);
  }
  return out;
}
