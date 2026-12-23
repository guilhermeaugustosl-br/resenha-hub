"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { fillCompleteTx, pauseForComplete, requestCompleteTx } from "@/lib/complete-db";
import type { AnyDb } from "@/lib/lobby-db";
import { rconExecMany } from "@/lib/rcon";
import { serverOf } from "@/lib/server-control";
import type { FormState } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Capitão ou admin pede complete para a vaga de um jogador. */
export async function requestComplete(_: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer();
  const matchId = String(form.get("matchId") ?? "");
  const outPlayerId = String(form.get("playerId") ?? "");
  if (!UUID.test(matchId) || !UUID.test(outPlayerId)) return { error: "Pedido inválido." };
  const db = getDb();
  const r = await requestCompleteTx(db as AnyDb, matchId, outPlayerId, me);
  if (!r.ok) return { error: r.error };
  // Partida rolando: pausa até o substituto entrar (ou os dois times darem .unpause).
  const [row] = await db
    .select({ serverId: schema.lobbies.serverId })
    .from(schema.matches)
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
    .where(eq(schema.matches.id, matchId))
    .limit(1);
  const srv = process.env.SECRETS_KEY && row ? await serverOf(row.serverId).catch(() => null) : null;
  if (srv) await pauseForComplete(db as AnyDb, matchId, (c) => rconExecMany(srv.host, srv.port, srv.password, c));
  revalidatePath(`/partidas/${matchId}`);
  return { ok: "Complete pedido. Quem clicar primeiro em Completar entra." };
}

/** Quem clicar primeiro entra no time da vaga. */
export async function fillComplete(_: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer();
  const substitutionId = String(form.get("substitutionId") ?? "");
  if (!UUID.test(substitutionId)) return { error: "Vaga inválida." };
  const db = getDb();
  const [row] = await db
    .select({ serverId: schema.lobbies.serverId })
    .from(schema.matchSubstitutions)
    .innerJoin(schema.matches, eq(schema.matches.id, schema.matchSubstitutions.matchId))
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
    .where(eq(schema.matchSubstitutions.id, substitutionId))
    .limit(1);
  if (!row) return { error: "Vaga não encontrada." };
  const srv = process.env.SECRETS_KEY ? await serverOf(row.serverId).catch(() => null) : null;
  try {
    const r = await fillCompleteTx(
      db as AnyDb,
      substitutionId,
      me,
      srv ? (cmds) => rconExecMany(srv.host, srv.port, srv.password, cmds) : null,
    );
    if (!r.ok) return { error: r.error };
    revalidatePath(`/partidas/${r.matchId}`);
    return { ok: "Você entrou no time. Conecte no servidor!", href: `/partidas/${r.matchId}` };
  } catch (e) {
    return { error: `Não deu para falar com o servidor (${(e as Error).message.slice(0, 80)}). Tente de novo.` };
  }
}
