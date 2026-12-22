/** Temporadas no banco: abrir, encerrar (congela a classificação) e consultar. */
import { and, asc, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import * as schema from "@/db/schema";
import type { AnyDb } from "./lobby-db";
import { rpLedger } from "./rp";
import { seasonTable, type SeasonMatch } from "./seasons";

type Result = { ok: true; id?: string } | { ok: false; error: string };

export type Season = typeof schema.seasons.$inferSelect;
export type StandingRow = {
  playerId: string;
  nickname: string;
  rating: number;
  played: number;
  wins: number;
  position: number | null;
};

export async function activeSeason(db: AnyDb): Promise<Season | null> {
  const [s] = await db
    .select()
    .from(schema.seasons)
    .where(eq(schema.seasons.isActive, true))
    .limit(1);
  return s ?? null;
}

export async function getSeason(db: AnyDb, id: string): Promise<Season | null> {
  const [s] = await db
    .select()
    .from(schema.seasons)
    .where(eq(schema.seasons.id, id))
    .limit(1);
  return s ?? null;
}

/** Todas as temporadas (ativa primeiro, depois as mais recentes) com o campeão. */
export async function listSeasons(db: AnyDb) {
  const s = schema.seasons;
  return db
    .select({
      id: s.id,
      name: s.name,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      isActive: s.isActive,
      championId: s.championId,
      champion: schema.players.nickname,
    })
    .from(s)
    .leftJoin(schema.players, eq(schema.players.id, s.championId))
    .orderBy(desc(s.isActive), desc(s.startsAt));
}

/** Partidas encerradas da temporada, em ordem, com quem jogou em cada time. */
export async function seasonMatches(
  db: AnyDb,
  seasonId: string,
): Promise<SeasonMatch[]> {
  const m = schema.matches;
  const mp = schema.matchPlayers;
  const rows = await db
    .select({
      id: m.id,
      winner: m.winner,
      finishedAt: m.finishedAt,
      playerId: mp.playerId,
      team: mp.team,
      perfFactor: mp.perfFactor,
    })
    .from(m)
    .innerJoin(mp, eq(mp.matchId, m.id))
    .where(and(eq(m.seasonId, seasonId), isNotNull(m.winner), eq(m.practice, false)))
    .orderBy(asc(m.finishedAt), asc(m.id));
  const ledger = await rpLedger(db);
  const out: SeasonMatch[] = [];
  for (const r of rows) {
    let cur = out.at(-1);
    if (cur?.id !== r.id) {
      cur = { id: r.id, winner: r.winner!, roster: [] };
      out.push(cur);
    }
    cur.roster.push({
      playerId: r.playerId,
      team: r.team,
      perfFactor: r.perfFactor,
      rpDelta: ledger.byMatch.get(r.id)?.get(r.playerId)?.delta,
    });
  }
  return out;
}

async function nicknames(db: AnyDb, ids: string[]) {
  if (!ids.length) return new Map<string, { nickname: string; isTest: boolean }>();
  const rows = await db
    .select({
      id: schema.players.id,
      nickname: schema.players.nickname,
      isTest: schema.players.isTest,
    })
    .from(schema.players)
    .where(inArray(schema.players.id, ids));
  return new Map(rows.map((r) => [r.id, r]));
}

/** Classificação calculada agora (temporada ativa). Jogadores de teste ficam de fora. */
async function liveStandings(db: AnyDb, seasonId: string): Promise<StandingRow[]> {
  const table = seasonTable(await seasonMatches(db, seasonId));
  const names = await nicknames(db, table.map((r) => r.playerId));
  const rows = table.filter((r) => names.get(r.playerId)?.isTest === false);
  // Recalcula as posições sem os jogadores de teste.
  let pos = 0;
  return rows.map((r) => ({
    ...r,
    nickname: names.get(r.playerId)!.nickname,
    position: r.position === null ? null : ++pos,
  }));
}

/** Classificação: congelada se a temporada já acabou, calculada na hora se está ativa. */
export async function seasonStandings(
  db: AnyDb,
  season: Pick<Season, "id" | "isActive">,
): Promise<StandingRow[]> {
  if (season.isActive) return liveStandings(db, season.id);
  const st = schema.seasonStandings;
  const rows = await db
    .select({
      playerId: st.playerId,
      nickname: schema.players.nickname,
      rating: st.rating,
      played: st.played,
      wins: st.wins,
      position: st.position,
    })
    .from(st)
    .innerJoin(schema.players, eq(schema.players.id, st.playerId))
    .where(eq(st.seasonId, season.id));
  return rows.sort(
    (a, b) =>
      (a.position ?? 9999) - (b.position ?? 9999) || b.rating - a.rating,
  );
}

/**
 * Abre uma temporada nova. Só pode haver uma ativa. Se `adoptLoose`, as
 * partidas já encerradas sem temporada passam a contar nela.
 */
export async function openSeasonTx(
  db: AnyDb,
  name: string,
  adoptLoose = false,
): Promise<Result> {
  const clean = name.trim().replace(/\s+/g, " ");
  if (clean.length < 3 || clean.length > 60)
    return { ok: false, error: "O nome precisa ter de 3 a 60 caracteres." };
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    if (await activeSeason(tx))
      return { ok: false, error: "Já existe uma temporada em andamento. Encerre-a antes." };
    const [s] = await tx
      .insert(schema.seasons)
      .values({ name: clean, startsAt: new Date(), isActive: true })
      .returning({ id: schema.seasons.id });
    if (adoptLoose) {
      await tx
        .update(schema.matches)
        .set({ seasonId: s.id })
        .where(
          and(
            isNull(schema.matches.seasonId),
            isNotNull(schema.matches.winner),
            eq(schema.matches.practice, false),
          ),
        );
      await tx
        .update(schema.ratingHistory)
        .set({ seasonId: s.id })
        .where(isNull(schema.ratingHistory.seasonId));
    }
    return { ok: true, id: s.id };
  });
}

/**
 * Refaz a classificação congelada de uma temporada já encerrada (usado quando
 * o admin corrige ou anula uma partida dela). O campeão pode mudar.
 */
export async function refreezeStandingsTx(tx: AnyDb, seasonId: string) {
  const rows = await liveStandings(tx, seasonId);
  await tx
    .delete(schema.seasonStandings)
    .where(eq(schema.seasonStandings.seasonId, seasonId));
  if (rows.length)
    await tx.insert(schema.seasonStandings).values(
      rows.map((r) => ({
        seasonId,
        playerId: r.playerId,
        position: r.position,
        rating: r.rating,
        played: r.played,
        wins: r.wins,
      })),
    );
  const championId = rows.find((r) => r.position === 1)?.playerId ?? null;
  await tx
    .update(schema.seasons)
    .set({ championId })
    .where(eq(schema.seasons.id, seasonId));
  return championId;
}

/** Encerra a temporada ativa: congela a classificação e grava o campeão. */
export async function closeSeasonTx(
  db: AnyDb,
  seasonId: string,
): Promise<Result & { championId?: string | null }> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const [season] = await tx
      .select()
      .from(schema.seasons)
      .where(eq(schema.seasons.id, seasonId))
      .for("update");
    if (!season?.isActive)
      return { ok: false, error: "Essa temporada não está em andamento." };
    // Partidas ainda em jogo continuam e vão cair na próxima temporada (ou em nenhuma).
    const rows = await liveStandings(tx, seasonId);
    if (rows.length)
      await tx.insert(schema.seasonStandings).values(
        rows.map((r) => ({
          seasonId,
          playerId: r.playerId,
          position: r.position,
          rating: r.rating,
          played: r.played,
          wins: r.wins,
        })),
      );
    const championId = rows.find((r) => r.position === 1)?.playerId ?? null;
    await tx
      .update(schema.seasons)
      .set({ isActive: false, endsAt: new Date(), championId })
      .where(eq(schema.seasons.id, seasonId));
    return { ok: true, championId };
  });
}
