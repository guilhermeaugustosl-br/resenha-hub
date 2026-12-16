import { getDb } from "@/db";
import { matchToken, sameToken } from "@/lib/crypto";
import { demoKey, recordDemo } from "@/lib/demos";
import type { AnyDb } from "@/lib/lobby-db";
import { TOKEN_HEADER } from "@/lib/matchzy";

export const dynamic = "force-dynamic";

/**
 * Chamada pelo Worker das demos (nunca recebe o arquivo, que vai direto ao
 * R2). O Worker repassa o token da partida que o MatchZy mandou:
 * - check: true → só confere o token antes de gravar no R2;
 * - sem check → registra a demo já gravada.
 */
export async function POST(request: Request) {
  let body: { matchid?: unknown; map?: unknown; size?: unknown; check?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const matchid = Number(body.matchid);
  const map = Number(body.map);
  const token = request.headers.get(TOKEN_HEADER) ?? "";
  if (
    !Number.isSafeInteger(matchid) ||
    matchid <= 0 ||
    !sameToken(token, matchToken(matchid))
  )
    return Response.json({ error: "não autorizado" }, { status: 401 });
  if (!Number.isInteger(map) || map < 0 || map > 4)
    return Response.json({ error: "mapa inválido" }, { status: 400 });
  if (body.check === true) return Response.json({ ok: true, key: demoKey(matchid, map) });

  const size = Number(body.size);
  if (!Number.isSafeInteger(size) || size <= 0)
    return Response.json({ error: "tamanho inválido" }, { status: 400 });
  await recordDemo(getDb() as AnyDb, {
    serverMatchId: matchid,
    mapNumber: map,
    objectKey: demoKey(matchid, map),
    sizeBytes: size,
  });
  return Response.json({ ok: true });
}
