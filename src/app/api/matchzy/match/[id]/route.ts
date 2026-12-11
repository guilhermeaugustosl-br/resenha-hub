import { getDb } from "@/db";
import { matchToken, sameToken } from "@/lib/crypto";
import type { AnyDb } from "@/lib/lobby-db";
import { TOKEN_HEADER } from "@/lib/matchzy";
import { configForMatch } from "@/lib/matchzy-db";

export const dynamic = "force-dynamic";

/**
 * Config da partida lida pelo servidor (matchzy_loadmatch_url). Fora do login:
 * a proteção é o token da partida no header, que só o site sabe gerar.
 */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/matchzy/match/[id]">,
) {
  const { id } = await ctx.params;
  const serverMatchId = Number(id);
  if (!Number.isSafeInteger(serverMatchId) || serverMatchId <= 0)
    return Response.json({ error: "id inválido" }, { status: 400 });
  const token = request.headers.get(TOKEN_HEADER) ?? "";
  if (!sameToken(token, matchToken(serverMatchId)))
    return Response.json({ error: "não autorizado" }, { status: 401 });

  const eventsUrl = `${new URL(request.url).origin}/api/matchzy/events`;
  const r = await configForMatch(
    getDb() as AnyDb,
    serverMatchId,
    eventsUrl,
    token,
  );
  if (!r.ok)
    return Response.json(
      { error: r.error, missing: r.missing },
      { status: 409 },
    );
  return Response.json(r.config, { headers: { "Cache-Control": "no-store" } });
}
