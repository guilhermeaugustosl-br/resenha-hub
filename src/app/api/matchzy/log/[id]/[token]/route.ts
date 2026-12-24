import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { completeFromChat, unpauseFromChat } from "@/lib/complete-db";
import { matchToken, sameToken } from "@/lib/crypto";
import type { AnyDb } from "@/lib/lobby-db";
import { rconExecMany } from "@/lib/rcon";
import { serverOf } from "@/lib/server-control";
import { chatCommand, parseChat } from "@/lib/server-log";
import { pollOnServerPush } from "@/lib/server-poll";

export const dynamic = "force-dynamic";

/**
 * Log do servidor CS2 (logaddress_add_http, ligado no Partida liberada).
 * O site só procura comandos de chat que o MatchZy não tem (.complete e o
 * .unpause da pausa do complete); o resto do log é descartado na hora, sem
 * banco (no máximo uma leitura do servidor a cada 8 s, depois da resposta).
 * Fora do login: a proteção é o token da partida no caminho.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/matchzy/log/[id]/[token]">) {
  const { id, token } = await ctx.params;
  const serverMatchId = Number(id);
  if (!Number.isSafeInteger(serverMatchId) || serverMatchId <= 0 || !sameToken(token, matchToken(serverMatchId)))
    return new Response(null, { status: 401 });
  const raw = await request.text();
  if (raw.length > 512_000) return new Response(null, { status: 413 });
  // O log chega o tempo todo: serve de batida para ler o servidor (5+5 min de
  // entrada) mesmo sem ninguém com a página da partida aberta na frente.
  pollOnServerPush(serverMatchId);
  const commands = parseChat(raw)
    .map((c) => ({ ...c, cmd: chatCommand(c.text) }))
    .filter((c) => c.cmd);
  if (!commands.length) return new Response(null, { status: 200 });

  const db = getDb();
  const [row] = await db
    .select({ serverId: schema.lobbies.serverId, finishedAt: schema.matches.finishedAt, status: schema.lobbies.status })
    .from(schema.matches)
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
    .where(eq(schema.matches.serverMatchId, serverMatchId))
    .limit(1);
  if (!row || row.finishedAt || row.status !== "live") return new Response(null, { status: 200 });
  const srv = process.env.SECRETS_KEY ? await serverOf(row.serverId).catch(() => null) : null;
  if (!srv) return new Response(null, { status: 200 });
  const run = (cmds: string[]) => rconExecMany(srv.host, srv.port, srv.password, cmds);
  for (const c of commands) {
    if (c.cmd === "complete") await completeFromChat(db as AnyDb, serverMatchId, c.steamId64, run);
    if (c.cmd === "unpause") await unpauseFromChat(db as AnyDb, serverMatchId, c.steamId64, run);
  }
  return new Response(null, { status: 200 });
}
