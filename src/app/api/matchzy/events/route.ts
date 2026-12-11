import { getDb } from "@/db";
import { matchToken, sameToken } from "@/lib/crypto";
import type { AnyDb } from "@/lib/lobby-db";
import { parseEvent, TOKEN_HEADER } from "@/lib/matchzy";
import { applyMatchzyEvent } from "@/lib/matchzy-db";

export const dynamic = "force-dynamic";

/**
 * Eventos do MatchZy (matchzy_remote_log_url). O MatchZy não reenvia evento
 * que falhou, então respondemos rápido e só recusamos o que não é dele.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > 256_000)
    return Response.json({ error: "grande demais" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const matchid = Number((body as { matchid?: unknown })?.matchid);
  const token = request.headers.get(TOKEN_HEADER) ?? "";
  if (
    !Number.isSafeInteger(matchid) ||
    matchid <= 0 ||
    !sameToken(token, matchToken(matchid))
  ) {
    return Response.json({ error: "não autorizado" }, { status: 401 });
  }

  const parsed = parseEvent(body);
  if ("ignored" in parsed)
    return Response.json({ ok: true, ignored: parsed.ignored });
  if ("invalid" in parsed) {
    console.warn(
      `[matchzy] evento inválido da partida ${matchid}: ${parsed.invalid}`,
    );
    return Response.json({ error: parsed.invalid }, { status: 400 });
  }
  const result = await applyMatchzyEvent(getDb() as AnyDb, parsed.known);
  console.info(`[matchzy] partida ${matchid} ${parsed.known.event}: ${result}`);
  return Response.json({ ok: true, result });
}
