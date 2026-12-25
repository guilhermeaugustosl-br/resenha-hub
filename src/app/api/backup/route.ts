import { getDb } from "@/db";
import { backupAuthorized, backupConfig, dumpSql, recordBackup, sealBackup } from "@/lib/backup";
import type { AnyDb } from "@/lib/lobby-db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const headers = { "Cache-Control": "no-store" };
const denied = () => Response.json({ error: "não autorizado" }, { status: 401, headers });

/**
 * Cópia do banco, já criptografada, para o Worker do Cloudflare guardar.
 * Sem BACKUP_TOKEN e BACKUP_RECIPIENT cadastrados, fica desligada (401 sempre).
 */
export async function GET(request: Request) {
  const cfg = backupConfig();
  if (!cfg || !backupAuthorized(request, cfg.token)) return denied();
  const file = await sealBackup(await dumpSql(getDb() as AnyDb), cfg.recipient);
  // Em fluxo: resposta inteira de uma vez para em 4,5 MB na Vercel.
  return new Response(new Blob([file as Uint8Array<ArrayBuffer>]).stream(), {
    headers: { ...headers, "Content-Type": "application/octet-stream", "X-Backup-Size": String(file.length) },
  });
}

/** O Worker confirma que guardou: vai para a auditoria e desliga o aviso de atraso. */
export async function POST(request: Request) {
  const cfg = backupConfig();
  if (!cfg || !backupAuthorized(request, cfg.token)) return denied();
  const body = (await request.json().catch(() => null)) as { key?: unknown; size?: unknown } | null;
  const key = String(body?.key ?? "");
  const size = Number(body?.size);
  if (!/^[\w./-]{1,100}$/.test(key) || !Number.isSafeInteger(size) || size <= 0)
    return Response.json({ error: "dados inválidos" }, { status: 400, headers });
  await recordBackup(getDb() as AnyDb, key, size);
  return Response.json({ ok: true }, { headers });
}
