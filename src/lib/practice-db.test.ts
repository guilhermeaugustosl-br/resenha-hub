/**
 * Partida de treino: mesmo fluxo da partida valendo (times, veto, placar),
 * mas não mexe em nota, patente, ranking, temporada, conquistas nem punições.
 */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { checkInAll } from "@/test/checkin";
import { createTestDb } from "@/test/pglite";
import { correctMatchTx } from "./correction-db";
import { listFinishedMatches, matchDetail } from "./history-db";
import { joinLobbyTx, refreshCheckinTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { patentes } from "./patentes-db";
import { ranking } from "./ranking-db";
import { finishMatchTx, saveMapScoreTx } from "./result-db";
import { activeSeason, openSeasonTx, seasonMatches } from "./seasons-db";
import { playerProfile } from "./stats-db";
import { drawMapsTx } from "./veto-db";
import { rivalidadesDe } from "./rivalidades-db";
import { raioXMapas } from "./mapas-db";

let db: AnyDb;
let ids: string[];

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  ids = [];
  for (let i = 0; i < 11; i++) {
    const [p] = await db
      .insert(schema.players)
      .values({ nickname: `j${i}` })
      .returning({ id: schema.players.id });
    ids.push(p.id);
  }
}, 30_000);

/** Lobby até "em jogo" (MD1 sorteado). */
async function liveLobby(practice: boolean): Promise<string> {
  const season = await activeSeason(db);
  const [l] = await db
    .insert(schema.lobbies)
    .values({
      createdBy: ids[0],
      format: "bo1",
      practice,
      seasonId: practice ? null : (season?.id ?? null),
    })
    .returning({ id: schema.lobbies.id });
  for (const p of ids.slice(0, 10)) await joinLobbyTx(db, l.id, p);
  await checkInAll(db, l.id);
  expect((await startBalancingTx(db, l.id)).ok).toBe(true);
  expect((await confirmTeamsTx(db, l.id)).ok).toBe(true);
  expect((await drawMapsTx(db, l.id)).ok).toBe(true);
  return l.id;
}
async function playAndFinish(practice: boolean, a = 13, b = 5) {
  const lobbyId = await liveLobby(practice);
  expect((await saveMapScoreTx(db, lobbyId, 1, a, b)).ok).toBe(true);
  expect((await finishMatchTx(db, lobbyId)).ok).toBe(true);
  const [m] = await db
    .select()
    .from(schema.matches)
    .where(eq(schema.matches.lobbyId, lobbyId));
  return m;
}
const ratings = async () =>
  new Map(
    (
      await db
        .select({ id: schema.players.id, mu: schema.players.ratingMu, s: schema.players.ratingSigma })
        .from(schema.players)
    ).map((r) => [r.id, `${r.mu}/${r.s}`]),
  );

describe("partida de treino (PGlite com as migrações reais)", () => {
  it("encerra com vencedor, mas sem mexer em nota, histórico de nota nem temporada", async () => {
    expect((await openSeasonTx(db, "Temporada 1")).ok).toBe(true);
    const before = await ratings();
    const m = await playAndFinish(true);
    expect(m.practice).toBe(true);
    expect(m.winner).toBe("A");
    expect(m.finishedAt).not.toBeNull();
    expect(m.seasonId).toBeNull();
    expect(await ratings()).toEqual(before);
    const mp = await db
      .select()
      .from(schema.matchPlayers)
      .where(eq(schema.matchPlayers.matchId, m.id));
    expect(mp).toHaveLength(10);
    expect(mp.every((r) => r.muAfter === null && r.sigmaAfter === null)).toBe(true);
    expect(await db.select().from(schema.ratingHistory)).toHaveLength(0);
    const season = (await activeSeason(db))!;
    expect(await seasonMatches(db, season.id)).toHaveLength(0);
  });

  it("fica fora de ranking, patentes, perfil, rivalidades e mapas", async () => {
    await playAndFinish(true);
    expect(await ranking(db)).toHaveLength(0);
    expect(await patentes(db)).toHaveLength(0);
    const prof = await playerProfile(db, ids[0]);
    expect(prof?.played).toBe(0);
    const riv = await rivalidadesDe(db, ids[0]);
    expect(JSON.stringify(riv)).not.toMatch(/"jogos":[1-9]/);
    const mapas = await raioXMapas(db, ids[0]);
    expect(mapas.every((x) => x.jogados === 0 && x.meu === null)).toBe(true);

    // Uma partida valendo depois entra normalmente.
    await playAndFinish(false);
    const r = await ranking(db);
    expect(r).toHaveLength(10);
    expect(r.every((x) => x.played === 1)).toBe(true);
    expect((await playerProfile(db, ids[0]))?.played).toBe(1);
  });

  it("aparece no histórico marcada como treino e o filtro separa treino de valendo", async () => {
    const treino = await playAndFinish(true);
    const valendo = await playAndFinish(false);
    const all = await listFinishedMatches(db, { page: 1 });
    expect(all.items.map((i) => [i.id, i.practice]).sort()).toEqual(
      [
        [treino.id, true],
        [valendo.id, false],
      ].sort(),
    );
    const t = await listFinishedMatches(db, { page: 1, kind: "treino" });
    expect(t.items.map((i) => i.id)).toEqual([treino.id]);
    const v = await listFinishedMatches(db, { page: 1, kind: "valendo" });
    expect(v.items.map((i) => i.id)).toEqual([valendo.id]);
    expect((await matchDetail(db, treino.id))?.practice).toBe(true);
    expect((await matchDetail(db, valendo.id))?.practice).toBe(false);
  });

  it("abrir temporada adotando partidas soltas não puxa treino", async () => {
    const treino = await playAndFinish(true);
    const valendo = await playAndFinish(false);
    expect((await openSeasonTx(db, "Temporada 1", true)).ok).toBe(true);
    const season = (await activeSeason(db))!;
    const [t] = await db.select().from(schema.matches).where(eq(schema.matches.id, treino.id));
    const [v] = await db.select().from(schema.matches).where(eq(schema.matches.id, valendo.id));
    expect(t.seasonId).toBeNull();
    expect(v.seasonId).toBe(season.id);
  });

  it("corrigir ou anular treino só troca placar/vencedor e não mexe em nota", async () => {
    const valendo = await playAndFinish(false);
    const treino = await playAndFinish(true);
    const before = await ratings();
    const r = await correctMatchTx(
      db,
      treino.id,
      { kind: "correct", maps: [{ order: 1, scoreA: 5, scoreB: 13 }] },
      ids[0],
      "placar errado",
    );
    expect(r).toEqual({ ok: true, before: "A", after: "B", replayed: 0, players: 0 });
    expect(await ratings()).toEqual(before);
    const [t] = await db.select().from(schema.matches).where(eq(schema.matches.id, treino.id));
    expect(t.winner).toBe("B");
    expect((await correctMatchTx(db, treino.id, { kind: "void" }, ids[0], "teste")).ok).toBe(true);
    expect(await ratings()).toEqual(before);
    const log = await db
      .select()
      .from(schema.auditLog)
      .where(and(eq(schema.auditLog.entityId, treino.id), eq(schema.auditLog.action, "match.voided")));
    expect(log[0]?.data).toMatchObject({ practice: true, replayed: 0 });

    // Corrigir a partida valendo anterior não refaz o treino que veio depois.
    const c = await correctMatchTx(
      db,
      valendo.id,
      { kind: "correct", maps: [{ order: 1, scoreA: 5, scoreB: 13 }] },
      ids[0],
      "placar errado",
    );
    expect(c.ok && c.replayed).toBe(0);
  });

  it("quem perde o prazo do check-in sai do treino, mas não leva falta", async () => {
    const [l] = await db
      .insert(schema.lobbies)
      .values({ createdBy: ids[0], practice: true })
      .returning({ id: schema.lobbies.id });
    const t0 = new Date("2026-12-11T20:00:00Z");
    for (const p of ids) await joinLobbyTx(db, l.id, p, t0); // 10 + 1 na fila
    const removed = await refreshCheckinTx(db, l.id, new Date(t0.getTime() + 60 * 60_000));
    expect(removed.length).toBeGreaterThan(0);
    expect(await db.select().from(schema.penalties)).toHaveLength(0);
  });

  it("o banco recusa treino preso a uma temporada", async () => {
    expect((await openSeasonTx(db, "Temporada 1")).ok).toBe(true);
    const season = (await activeSeason(db))!;
    await expect(
      db.insert(schema.lobbies).values({ createdBy: ids[0], practice: true, seasonId: season.id }),
    ).rejects.toThrow();
  });
});
