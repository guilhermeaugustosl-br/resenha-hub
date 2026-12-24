import { createHash } from "node:crypto";
import { getDb } from "@/db";
import { matchToken, sameToken } from "@/lib/crypto";
import type { AnyDb } from "@/lib/lobby-db";
import { eventMeta, KEEP_PAYLOAD, parseEvent, TOKEN_HEADER } from "@/lib/matchzy";
import {
  applyMatchzyEvent,
  matchByServerId,
  recordMatchzyEvent,
  setMatchzyEventResult,
} from "@/lib/matchzy-db";
import { gatherOnTs } from "@/lib/teamspeak-hooks";
import { timelineFromMatchzy } from "@/lib/match-flow-db";
import { pollOnServerPush } from "@/lib/server-poll";

export const dynamic = "force-dynamic";
// O series_end pode esperar até 30 s pelo último round (SERIES_END_WAIT em
// matchzy-db.ts), sem transação aberta. 60 s cobre isso com folga e fica no
// limite do timeout HTTP do MatchZy (60 s); o plano da Vercel aceita até 300 s.
export const maxDuration = 60;

/**
 * Eventos do MatchZy (matchzy_remote_log_url). O MatchZy não reenvia evento
 * que falhou, então respondemos rápido e só recusamos o que não é dele.
 * Cada evento vai para o log (matchzy_events); corpo repetido não é aplicado
 * de novo, e a aplicação em si também é idempotente.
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

  // Evento do servidor também vale como batida para ler o estado (tempo de entrada).
  pollOnServerPush(matchid);

  const parsed = parseEvent(body);
  if ("invalid" in parsed) {
    console.warn(
      `[matchzy] evento inválido da partida ${matchid}: ${parsed.invalid}`,
    );
    return Response.json({ error: parsed.invalid }, { status: 400 });
  }

  const db = getDb() as AnyDb;
  const meta = eventMeta(body);
  const logged = await recordMatchzyEvent(db, {
    serverMatchId: matchid,
    ...meta,
    bodyHash: createHash("sha256").update(raw).digest("hex"),
    payload: KEEP_PAYLOAD.has(meta.event) ? body : null,
  });
  if (!logged) return Response.json({ ok: true, duplicate: true });
  // Linha do tempo da página da partida (início, rounds, mapa, série).
  // Não pode derrubar o resto: o MatchZy não reenvia evento que falhou.
  try {
    const m = await matchByServerId(db, matchid);
    if (m) await timelineFromMatchzy(db, m.match.id, body, "known" in parsed ? parsed.known : null);
  } catch (e) {
    console.warn(`[matchzy] linha do tempo da partida ${matchid}: ${(e as Error).message}`);
  }
  if ("ignored" in parsed)
    return Response.json({ ok: true, ignored: parsed.ignored });

  let result: string;
  try {
    result = await applyMatchzyEvent(db, parsed.known);
  } catch (e) {
    result = `erro: ${(e as Error).message}`;
    await setMatchzyEventResult(db, logged.id, result, true).catch(() => {});
    console.error(`[matchzy] partida ${matchid} ${parsed.known.event}: ${result}`);
    return Response.json({ error: "falha ao aplicar" }, { status: 500 });
  }
  await setMatchzyEventResult(db, logged.id, result);
  // Acabou: todo mundo de volta ao canal geral (gatherAll confere se encerrou mesmo).
  if (result.includes("partida encerrada")) {
    const m = await matchByServerId(db, matchid).catch(() => null);
    if (m) gatherOnTs(m.match.lobbyId);
  }
  console.info(`[matchzy] partida ${matchid} ${parsed.known.event}: ${result}`);
  return Response.json({ ok: true, result });
}
