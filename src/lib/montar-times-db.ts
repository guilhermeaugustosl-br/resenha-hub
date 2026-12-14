/** Lista do Montar times: só jogadores reais e ativos (RH-BL-6). */
import { and, asc, eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import type { AnyDb } from "./lobby-db";

/**
 * Jogadores que aparecem para marcar no Montar times, para qualquer papel.
 * Fora: jogador de teste (antes admin via "(teste)" na lista) e quem não
 * está ativo (excluído, banido).
 */
export async function pessoasParaSortear(db: AnyDb) {
  const p = schema.players;
  return db
    .select({ id: p.id, nickname: p.nickname, mu: p.ratingMu, sigma: p.ratingSigma })
    .from(p)
    .where(and(eq(p.status, "active"), eq(p.isTest, false)))
    .orderBy(asc(p.nickname));
}
