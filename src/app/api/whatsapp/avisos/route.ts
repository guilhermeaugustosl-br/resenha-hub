import { getDb } from "@/db";
import { sameToken } from "@/lib/crypto";
import type { AnyDb } from "@/lib/lobby-db";
import { fixedSiteUrl } from "@/lib/site-url";
import { groupMessages } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };

/**
 * O robô do WhatsApp (whatsapp-bot/) pergunta aqui o que mandar no grupo.
 * Só leitura. Sem WHATSAPP_BOT_TOKEN cadastrado, fica desligado (401 sempre).
 */
export async function GET(request: Request) {
  const secret = process.env.WHATSAPP_BOT_TOKEN?.trim() ?? "";
  const given = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1] ?? "";
  if (secret.length < 32 || !sameToken(given, secret))
    return Response.json({ error: "Token inválido." }, { status: 401, headers });
  const site = fixedSiteUrl() ?? new URL(request.url).origin;
  return Response.json({ messages: await groupMessages(getDb() as AnyDb, site) }, { headers });
}
