/** Partidas encerradas (sem jogador de teste) de um jogador, para as rivalidades. */
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import type { AnyDb } from "./lobby-db";
import { resumo, type Confronto, type Partida } from "./rivalidades";

export type ConfrontoNick = Confronto & { nickname: string };
export type Rivalidades = Record<
  "fregueses" | "algozes" | "melhoresDuplas" | "pioresDuplas",
  ConfrontoNick[]
>;

export async function rivalidadesDe(db: AnyDb, playerId: string): Promise<Rivalidades> {
  const m = schema.matches;
  const mp = schema.matchPlayers;
  const p = schema.players;
  const minhas = (
    await db
      .select({ id: m.id, winner: m.winner })
      .from(m)
      .innerJoin(mp, and(eq(mp.matchId, m.id), eq(mp.playerId, playerId)))
      .where(
        and(
          isNotNull(m.winner), eq(m.practice, false),
          sql`not exists (select 1 from ${mp} x join ${p} on ${p.id} = x.player_id
                          where x.match_id = ${m.id} and ${p.isTest})`,
        ),
      )
  );
  const vazio: Rivalidades = { fregueses: [], algozes: [], melhoresDuplas: [], pioresDuplas: [] };
  if (minhas.length === 0) return vazio;

  const linhas = await db
    .select({ matchId: mp.matchId, playerId: mp.playerId, team: mp.team, nickname: p.nickname })
    .from(mp)
    .innerJoin(p, eq(p.id, mp.playerId))
    .where(inArray(mp.matchId, minhas.map((x) => x.id)));
  const nick = new Map(linhas.map((l) => [l.playerId, l.nickname]));
  const partidas: Partida[] = minhas.map((x) => ({
    matchId: x.id,
    winner: x.winner!,
    jogadores: linhas.filter((l) => l.matchId === x.id),
  }));
  const r = resumo(playerId, partidas);
  const comNick = (cs: Confronto[]) => cs.map((c) => ({ ...c, nickname: nick.get(c.playerId) ?? "?" }));
  return {
    fregueses: comNick(r.fregueses),
    algozes: comNick(r.algozes),
    melhoresDuplas: comNick(r.melhoresDuplas),
    pioresDuplas: comNick(r.pioresDuplas),
  };
}
