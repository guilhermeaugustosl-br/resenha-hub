/** Nível de Comprometimento lido do banco (faltas + partidas jogadas). */
import { and, inArray, isNotNull, isNull, eq, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { COMMITMENT, commitmentScore, type CommitmentEvent } from "./commitment";
import { STRIKE_REASONS } from "./discipline";
import type { AnyDb } from "./lobby-db";

export type Commitment = { score: number; faltas: number };

const FULL: Commitment = { score: COMMITMENT.max, faltas: 0 };

/**
 * Comprometimento de cada jogador pedido. Quem não aparece no mapa tem 100.
 * Faltas: no-show e abandono não anulados (de qualquer época). Partidas: só
 * as valendo (sem treino) que terminaram com vencedor.
 */
export async function commitmentOf(db: AnyDb, playerIds: string[]): Promise<Map<string, Commitment>> {
  const out = new Map<string, Commitment>();
  if (!playerIds.length) return out;
  const p = schema.penalties;
  const faltas = await db
    .select({ playerId: p.playerId, reason: p.reason, at: p.createdAt })
    .from(p)
    .where(and(inArray(p.playerId, playerIds), inArray(p.reason, [...STRIKE_REASONS]), isNull(p.revokedAt)));
  if (!faltas.length) return out;

  const comFalta = [...new Set(faltas.map((f) => f.playerId))];
  const mp = schema.matchPlayers;
  const m = schema.matches;
  const jogos = await db
    .select({ playerId: mp.playerId, at: sql<Date>`coalesce(${m.finishedAt}, ${m.createdAt})` })
    .from(mp)
    .innerJoin(m, eq(m.id, mp.matchId))
    .where(and(inArray(mp.playerId, comFalta), isNotNull(m.winner), eq(m.practice, false)));

  const events = new Map<string, CommitmentEvent[]>();
  const push = (id: string, e: CommitmentEvent) => events.set(id, [...(events.get(id) ?? []), e]);
  for (const f of faltas) push(f.playerId, { at: f.at, kind: f.reason === "abandon" ? "abandon" : "no_show" });
  for (const j of jogos) push(j.playerId, { at: new Date(j.at), kind: "match" });
  for (const id of comFalta) {
    out.set(id, {
      score: commitmentScore(events.get(id) ?? []),
      faltas: faltas.filter((f) => f.playerId === id).length,
    });
  }
  return out;
}

export async function commitmentOfOne(db: AnyDb, playerId: string): Promise<Commitment> {
  return (await commitmentOf(db, [playerId])).get(playerId) ?? FULL;
}

export const fullCommitment = FULL;
