import "server-only";
import { and, eq } from "drizzle-orm";
import { after } from "next/server";
import { getDb, schema } from "@/db";
import type { AnyDb } from "./lobby-db";
import { pollServer, POLL_GAP_MS } from "./match-flow-db";
import { rconExecMany, REFUSED_MESSAGE } from "./rcon";
import { serverOf } from "./server-control";
import { splitTeamsOnTs } from "./teamspeak-hooks";

/**
 * Uma leitura do servidor (get5_status + status_json) de uma partida com o
 * lobby ao vivo. A trava do banco (POLL_GAP_MS) garante no máximo uma leitura
 * por partida nesse intervalo, venha de onde vier o pedido.
 */
export async function pollLiveMatch(
  by: { matchId: string } | { serverMatchId: number },
): Promise<boolean> {
  if (!process.env.SECRETS_KEY) return false;
  const db = getDb();
  const [row] = await db
    .select({ matchId: schema.matches.id, serverId: schema.lobbies.serverId, lobbyId: schema.lobbies.id })
    .from(schema.matches)
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
    .where(
      and(
        "matchId" in by
          ? eq(schema.matches.id, by.matchId)
          : eq(schema.matches.serverMatchId, by.serverMatchId),
        eq(schema.lobbies.status, "live"),
      ),
    )
    .limit(1);
  if (!row) return false;
  const srv = await serverOf(row.serverId).catch(() => null);
  if (!srv) return false;
  const read = await pollServer(
    db as AnyDb,
    row.matchId,
    (cmds) => rconExecMany(srv.host, srv.port, srv.password, cmds),
    new Date(),
    REFUSED_MESSAGE.slice(0, 20),
  );
  // Quem entrou no TS atrasado vai para o canal do time (uma vez só por partida).
  if (read) splitTeamsOnTs(row.lobbyId, "new");
  return read;
}

// Última tentativa por partida nesta instância: o log do CS2 chega várias
// vezes por segundo e não precisa ir ao banco a cada linha.
const lastPush = new Map<number, number>();

/**
 * O servidor mandou algo (log HTTP ou evento do MatchZy): aproveita para ler
 * o estado depois da resposta. Assim o aquecimento de 5 min, as faltas e a
 * saída aos 10 min correm mesmo com todo mundo dentro do jogo e nenhuma aba
 * do site aberta na frente.
 */
export function pollOnServerPush(serverMatchId: number, now = Date.now()): void {
  const last = lastPush.get(serverMatchId) ?? 0;
  if (now - last < POLL_GAP_MS) return;
  lastPush.set(serverMatchId, now);
  if (lastPush.size > 200) lastPush.clear();
  after(async () => {
    await pollLiveMatch({ serverMatchId }).catch((e: Error) =>
      console.warn(`[servidor] leitura da partida ${serverMatchId}: ${e.message}`),
    );
  });
}
