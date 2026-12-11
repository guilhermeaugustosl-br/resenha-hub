/** Consultas do Raio-X dos mapas. Só partidas encerradas e sem jogador de teste. */
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import type { AnyDb } from "./lobby-db";
import { meuRecord, raioX, type MapaJogado, type RaioX } from "./mapas";

export type MapaRaioX = RaioX & {
  slug: string;
  name: string;
  inPool: boolean;
  meu: { v: number; d: number } | null;
};

export async function raioXMapas(db: AnyDb, meId: string): Promise<MapaRaioX[]> {
  const m = schema.matches;
  const mp = schema.matchPlayers;
  const p = schema.players;
  const mm = schema.matchMaps;

  const validas = (
    await db
      .select({ id: m.id })
      .from(m)
      .where(
        and(
          isNotNull(m.winner), eq(m.practice, false),
          sql`not exists (select 1 from ${mp} join ${p} on ${p.id} = ${mp.playerId}
                          where ${mp.matchId} = ${m.id} and ${p.isTest})`,
        ),
      )
  ).map((r) => r.id);

  const maps = await db.select().from(schema.maps).orderBy(asc(schema.maps.name));
  if (validas.length === 0)
    return maps
      .filter((x) => x.inPool)
      .map((x) => ({ ...raioX(x.id, [], [], []), slug: x.slug, name: x.name, inPool: x.inPool, meu: null }));

  const jogados: MapaJogado[] = (
    await db
      .select({
        mapId: mm.mapId,
        matchId: mm.matchId,
        scoreA: mm.scoreA,
        scoreB: mm.scoreB,
        teamAStartSide: mm.teamAStartSide,
        pickedBy: mm.pickedBy,
      })
      .from(mm)
      .where(and(inArray(mm.matchId, validas), isNotNull(mm.scoreA), isNotNull(mm.scoreB)))
  ).map((r) => ({ ...r, scoreA: r.scoreA!, scoreB: r.scoreB! }));

  const va = schema.vetoActions;
  const veto = await db
    .select({ mapId: va.mapId, kind: va.kind })
    .from(va)
    .where(inArray(va.matchId, validas));

  const st = schema.matchPlayerMapStats;
  const stats = await db
    .select({
      mapId: mm.mapId,
      playerId: st.playerId,
      nickname: p.nickname,
      kills: st.kills,
      deaths: st.deaths,
      assists: st.assists,
      damage: st.damage,
      headshotKills: st.headshotKills,
      roundsPlayed: st.roundsPlayed,
    })
    .from(st)
    .innerJoin(mm, and(eq(mm.matchId, st.matchId), eq(mm.order, st.mapOrder)))
    .innerJoin(p, eq(p.id, st.playerId))
    .where(inArray(st.matchId, validas));

  const meusTimes = new Map(
    (
      await db
        .select({ matchId: mp.matchId, team: mp.team })
        .from(mp)
        .where(and(eq(mp.playerId, meId), inArray(mp.matchId, validas)))
    ).map((r) => [r.matchId, r.team]),
  );
  const rec = meuRecord(
    jogados
      .filter((j) => meusTimes.has(j.matchId))
      .map((j) => ({ ...j, meuTime: meusTimes.get(j.matchId)! })),
  );

  return maps
    .map((x) => ({
      ...raioX(x.id, jogados, veto, stats),
      slug: x.slug,
      name: x.name,
      inPool: x.inPool,
      meu: rec.get(x.id) ?? null,
    }))
    .filter((x) => x.inPool || x.jogados > 0)
    .sort((a, b) => b.jogados - a.jogados || b.picks - a.picks || a.name.localeCompare(b.name));
}
