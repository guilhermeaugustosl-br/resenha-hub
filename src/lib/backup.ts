/**
 * Backup diário do banco (cloudflare/backup/README.md). O Worker do Cloudflare
 * busca a cópia em /api/backup e guarda num bucket privado. O que sai daqui já
 * vai criptografado (formato age) para a chave pública BACKUP_RECIPIENT: nem o
 * site nem o Cloudflare conseguem abrir, só quem tem a chave privada.
 *
 * A cópia é um .sql só com dados: a estrutura está nas migrações de drizzle/.
 */
import { randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import { Encrypter } from "age-encryption";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { sameToken } from "./crypto";
import type { AnyDb } from "./lobby-db";

/** Passou disso sem backup novo, o gerenciamento avisa os admins. */
export const BACKUP_LATE_HOURS = 36;

/** Contas de login: sem elas ninguém entra depois de restaurar. Sessões ficam de fora. */
const AUTH_TABLES = ["users", "identities"];
/** Só freio de tentativas, apagado em 1 dia. */
const SKIP = ["login_attempts"];

type Env = Record<string, string | undefined>;

/** Ligado só com as duas variáveis certas na Vercel. */
export function backupConfig(env: Env = process.env): { token: string; recipient: string } | null {
  const token = env.BACKUP_TOKEN?.trim() ?? "";
  const recipient = env.BACKUP_RECIPIENT?.trim() ?? "";
  return token.length >= 32 && /^age1[0-9a-z]{20,}$/.test(recipient) ? { token, recipient } : null;
}

export function backupAuthorized(request: Request, token: string): boolean {
  const given = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1] ?? "";
  return sameToken(given, token);
}

const ident = (s: string) => `"${s.replaceAll('"', '""')}"`;

async function rows<T>(db: AnyDb, q: ReturnType<typeof sql>): Promise<T[]> {
  const res: unknown = await db.execute(q);
  return (Array.isArray(res) ? res : (res as { rows: unknown[] }).rows) as T[];
}

/** Todos os dados num .sql que esvazia as tabelas do site e as preenche de novo, numa transação só. */
export async function dumpSql(db: AnyDb, now = new Date()): Promise<string> {
  return db.transaction(
    async (t) => {
      const tx = t as AnyDb;
      const tables = await rows<{ s: string; t: string; cols: string }>(
        tx,
        sql`select n.nspname as s, c.relname as t,
                   string_agg(quote_ident(a.attname), ', ' order by a.attnum) as cols
            from pg_class c
            join pg_namespace n on n.oid = c.relnamespace
            join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
            where c.relkind = 'r'
              and (n.nspname = 'public'
                   or (n.nspname = 'auth' and c.relname in (${sql.join(AUTH_TABLES.map((x) => sql`${x}`), sql`, `)})))
            group by 1, 2 order by 1, 2`,
      );
      const site = tables.filter((x) => x.s === "public").map((x) => `public.${ident(x.t)}`);
      const out = [
        `-- RESENHA HUB, cópia de ${now.toISOString()}. Como restaurar: cloudflare/backup/README.md`,
        "begin;",
        "-- Sem gatilhos nem ordem de chaves estrangeiras enquanto carrega.",
        "set local session_replication_role = replica;",
        `truncate ${site.join(", ")};`,
      ];
      for (const { s, t: name, cols } of tables) {
        if (s === "public" && SKIP.includes(name)) continue;
        const target = `${ident(s)}.${ident(name)}`;
        const [r] = await rows<{ n: number; data: string | null }>(
          tx,
          sql`select count(*)::int as n, json_agg(x)::text as data from ${sql.raw(target)} x`,
        );
        out.push(`-- ${s}.${name}: ${r.n}`);
        if (!r.data) continue;
        // Marca aleatória: nenhum texto digitado por alguém consegue fechar o bloco.
        const tag = `$d${randomBytes(12).toString("hex")}$`;
        out.push(
          `insert into ${target} (${cols}) overriding system value`,
          `select ${cols} from json_populate_recordset(null::${target}, ${tag}${r.data}${tag})` +
            // Conta de login que já existe continua como está.
            (s === "auth" ? " on conflict do nothing;" : ";"),
        );
      }
      const seqs = await rows<{ seq: string; v: string; called: boolean }>(
        tx,
        sql`select quote_ident(schemaname) || '.' || quote_ident(sequencename) as seq,
                   coalesce(last_value, start_value)::text as v, last_value is not null as called
            from pg_sequences where schemaname = 'public' order by 1`,
      );
      for (const q of seqs) out.push(`select setval('${q.seq.replaceAll("'", "''")}', ${q.v}, ${q.called});`);
      out.push("commit;", "");
      return out.join("\n");
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

/** Compacta e criptografa. Abre com `age -d -i chave.txt arquivo | gunzip`. */
export async function sealBackup(dump: string, recipient: string): Promise<Uint8Array> {
  const e = new Encrypter();
  e.addRecipient(recipient);
  return e.encrypt(gzipSync(dump));
}

export async function recordBackup(db: AnyDb, key: string, size: number): Promise<void> {
  await db
    .insert(schema.auditLog)
    .values({ actorId: null, action: "backup.saved", entity: "backup", data: { key, size } });
}

/** O último backup guardado está velho (ou nunca houve)? Desligado não conta. */
export async function backupLate(db: AnyDb, env: Env = process.env): Promise<boolean> {
  if (!backupConfig(env)) return false;
  const a = schema.auditLog;
  const [recent] = await db
    .select({ id: a.id })
    .from(a)
    .where(
      and(
        eq(a.action, "backup.saved"),
        gt(a.createdAt, sql`now() - make_interval(hours => ${BACKUP_LATE_HOURS})`),
      ),
    )
    .orderBy(desc(a.createdAt))
    .limit(1);
  return !recent;
}
