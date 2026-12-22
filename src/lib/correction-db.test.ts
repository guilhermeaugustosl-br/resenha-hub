import { and, asc, eq, isNotNull } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { checkInAll } from "@/test/checkin";
import { createTestDb } from "@/test/pglite";
import { purgeTestDataTx, setLevelTx } from "./admin-db";
import { correctMatchTx } from "./correction-db";
import { levelToRating } from "./levels";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { rateMatch } from "./result";
import { finishMatchTx, saveMapScoreTx } from "./result-db";
import { closeSeasonTx, getSeason, openSeasonTx, seasonStandings } from "./seasons-db";
import { drawMapsTx } from "./veto-db";
import type { Team } from "./veto";

let db: AnyDb;
let ids: string[];
let clock = Date.UTC(2026, 11, 1, 22);

/** Joga uma partida com os jogadores escolhidos; `win` vence o primeiro mapa (e o segundo na MD3). */
async function play(players: string[], win: Team, format: "bo1" | "bo3" = "bo1") {
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: ids[0], format })
    .returning({ id: schema.lobbies.id });
  for (const p of players) await joinLobbyTx(db, l.id, p);
  await checkInAll(db, l.id);
  await startBalancingTx(db, l.id);
  await confirmTeamsTx(db, l.id);
  await drawMapsTx(db, l.id);
  const [a, b] = win === "A" ? [13, 5] : [5, 13];
  expect((await saveMapScoreTx(db, l.id, 1, a, b)).ok).toBe(true);
  if (format === "bo3") expect((await saveMapScoreTx(db, l.id, 2, a, b)).ok).toBe(true);
  expect((await finishMatchTx(db, l.id)).ok).toBe(true);
  // Horários bem separados: a ordem das partidas fica sem empate.
  clock += 3_600_000;
  const [m] = await db
    .update(schema.matches)
    .set({ finishedAt: new Date(clock) })
    .where(eq(schema.matches.lobbyId, l.id))
    .returning({ id: schema.matches.id });
  return m.id;
}

/** Refaz todas as notas do zero, em memória, só com as partidas que valem. */
/** Padrão da coluna (jogadores daqui são inseridos direto, sem o cadastro). */
const INSERT_DEFAULT = { mu: 25, sigma: 25 / 3 };
/** Rating de partida de cada um (o padrão do cadastro, ou o nível escolhido). */
let start = new Map<string, { mu: number; sigma: number }>();

async function expectedRatings() {
  const m = schema.matches;
  const mp = schema.matchPlayers;
  const rows = await db
    .select({ id: m.id, winner: m.winner, playerId: mp.playerId, team: mp.team })
    .from(m)
    .innerJoin(mp, eq(mp.matchId, m.id))
    .where(isNotNull(m.winner))
    .orderBy(asc(m.finishedAt), asc(m.id));
  const r = new Map(ids.map((id) => [id, start.get(id) ?? INSERT_DEFAULT]));
  const perMatch = new Map<string, Map<string, { mu: number; sigma: number }>>();
  const order = [...new Set(rows.map((x) => x.id))];
  for (const id of order) {
    const roster = rows.filter((x) => x.id === id);
    const side = (t: Team) =>
      roster.filter((x) => x.team === t).map((x) => ({ id: x.playerId, ...r.get(x.playerId)! }));
    const next = rateMatch(side("A"), side("B"), roster[0].winner!);
    for (const [pid, v] of next) r.set(pid, v);
    perMatch.set(id, next);
  }
  return { final: r, perMatch };
}

async function expectConsistent() {
  const { final, perMatch } = await expectedRatings();
  const players = await db.select().from(schema.players);
  for (const p of players) {
    expect(p.ratingMu).toBeCloseTo(final.get(p.id)!.mu, 9);
    expect(p.ratingSigma).toBeCloseTo(final.get(p.id)!.sigma, 9);
  }
  for (const [matchId, next] of perMatch) {
    const mp = await db
      .select()
      .from(schema.matchPlayers)
      .where(eq(schema.matchPlayers.matchId, matchId));
    const rh = await db
      .select()
      .from(schema.ratingHistory)
      .where(eq(schema.ratingHistory.matchId, matchId));
    expect(rh).toHaveLength(mp.length);
    for (const row of mp) {
      expect(row.muAfter).toBeCloseTo(next.get(row.playerId)!.mu, 9);
      const h = rh.find((x) => x.playerId === row.playerId)!;
      expect(h.mu).toBeCloseTo(next.get(row.playerId)!.mu, 9);
      expect(h.sigma).toBeCloseTo(next.get(row.playerId)!.sigma, 9);
    }
  }
}

const matchRow = async (id: string) =>
  (await db.select().from(schema.matches).where(eq(schema.matches.id, id)))[0];

describe("corrigir e anular resultado (PGlite)", () => {
  beforeEach(async () => {
    ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
    ids = [];
    start = new Map();
    for (let i = 0; i < 12; i++) {
      const [p] = await db
        .insert(schema.players)
        .values({ nickname: `j${i}` })
        .returning({ id: schema.players.id });
      ids.push(p.id);
    }
  }, 30_000);

  it("virar o vencedor de uma partida antiga refaz a corrente inteira", async () => {
    const m1 = await play(ids.slice(0, 10), "A");
    await play(ids.slice(2, 12), "B");
    await play(ids.slice(1, 11), "A");
    await expectConsistent();
    const before = (await db.select().from(schema.players)).map((p) => p.ratingMu);

    const r = await correctMatchTx(
      db,
      m1,
      { kind: "correct", maps: [{ order: 1, scoreA: 9, scoreB: 13 }] },
      ids[0],
      "placar lançado invertido",
    );
    expect(r).toEqual({ ok: true, before: "A", after: "B", replayed: 2, players: 12 });
    expect((await matchRow(m1)).winner).toBe("B");
    const [map] = await db
      .select()
      .from(schema.matchMaps)
      .where(eq(schema.matchMaps.matchId, m1));
    expect([map.scoreA, map.scoreB]).toEqual([9, 13]);
    await expectConsistent();
    const after = (await db.select().from(schema.players)).map((p) => p.ratingMu);
    expect(after).not.toEqual(before);

    const [log] = await db
      .select()
      .from(schema.auditLog)
      .where(and(eq(schema.auditLog.entityId, m1), eq(schema.auditLog.action, "match.corrected")));
    expect(log.actorId).toBe(ids[0]);
    expect(log.data).toMatchObject({ reason: "placar lançado invertido", winnerBefore: "A", winnerAfter: "B" });
  });

  it("trocar o nível inicial de quem já jogou refaz a corrente desde a 1ª partida dele", async () => {
    await play(ids.slice(0, 10), "A"); // j11 fica de fora
    const m2 = await play(ids.slice(2, 12), "B");
    await play(ids.slice(1, 11), "A");
    const mu = async (id: string) =>
      (await db.select().from(schema.players).where(eq(schema.players.id, id)))[0].ratingMu;
    const j0Before = await mu(ids[0]);
    const j2Before = await mu(ids[2]);

    const r = await setLevelTx(db, ids[11], 8);
    expect(r).toEqual({ ok: true, count: 2 });
    start.set(ids[11], levelToRating(8));
    await expectConsistent();
    const [first] = await db
      .select()
      .from(schema.matchPlayers)
      .where(and(eq(schema.matchPlayers.matchId, m2), eq(schema.matchPlayers.playerId, ids[11])));
    expect(first.muBefore).toBeCloseTo(levelToRating(8).mu, 9);
    expect(await mu(ids[2])).not.toBeCloseTo(j2Before, 6);
    // j0 só jogou a 1ª partida, antes da estreia do j11: não muda.
    expect(await mu(ids[0])).toBe(j0Before);

    // Quem nunca jogou só troca o rating.
    const [novo] = await db
      .insert(schema.players)
      .values({ nickname: "novo" })
      .returning({ id: schema.players.id });
    expect(await setLevelTx(db, novo.id, 5)).toEqual({ ok: true, count: 0 });
  });

  it("restaurar uma partida anulada usa as notas de agora, não as de quando foi anulada", async () => {
    const m1 = await play(ids.slice(0, 10), "A");
    const m2 = await play(ids.slice(2, 12), "B");
    await play(ids.slice(1, 10).concat(ids[0]), "A"); // j10 e j11 não jogam depois da m2
    await correctMatchTx(db, m2, { kind: "void" }, ids[0], "servidor caiu");
    // Enquanto a m2 está anulada, a m1 muda de vencedor e o j11 muda de nível.
    const flip = { kind: "correct" as const, maps: [{ order: 1, scoreA: 9, scoreB: 13 }] };
    expect((await correctMatchTx(db, m1, flip, ids[0], "invertido")).ok).toBe(true);
    expect((await setLevelTx(db, ids[11], 8)).ok).toBe(true);
    start.set(ids[11], levelToRating(8));

    const back = await correctMatchTx(db, m2, { kind: "correct", maps: [], winner: "B" }, ids[0], "valeu sim");
    expect(back).toMatchObject({ ok: true, before: null, after: "B", replayed: 1 });
    await expectConsistent();
  });

  it("limpar dados de teste não apaga o que foi ganho nas partidas reais de depois", async () => {
    await play(ids.slice(0, 10), "A");
    const [bot] = await db
      .insert(schema.players)
      .values({ nickname: "teste01", isTest: true })
      .returning({ id: schema.players.id });
    await play([...ids.slice(2, 11), bot.id], "B"); // partida com jogador de teste
    await play(ids.slice(1, 11), "A");
    await play(ids.slice(2, 12), "B");

    expect(await purgeTestDataTx(db)).toEqual({ ok: true, count: 1 });
    expect(await db.select().from(schema.matches)).toHaveLength(3);
    await expectConsistent();
  });

  it("anular tira a partida das notas, do histórico e da contagem; dá para restaurar", async () => {
    await play(ids.slice(0, 10), "A");
    const m2 = await play(ids.slice(2, 12), "B");
    await play(ids.slice(1, 11), "A");

    const r = await correctMatchTx(db, m2, { kind: "void" }, ids[0], "servidor caiu no meio");
    expect(r).toMatchObject({ ok: true, before: "B", after: null, replayed: 1 });
    expect((await matchRow(m2)).winner).toBeNull();
    const mp = await db
      .select()
      .from(schema.matchPlayers)
      .where(eq(schema.matchPlayers.matchId, m2));
    expect(mp.every((x) => x.muAfter === null && x.sigmaAfter === null)).toBe(true);
    expect(
      await db.select().from(schema.ratingHistory).where(eq(schema.ratingHistory.matchId, m2)),
    ).toHaveLength(0);
    await expectConsistent();
    // j11 só jogou a partida anulada: volta à nota inicial.
    const [j11] = await db.select().from(schema.players).where(eq(schema.players.id, ids[11]));
    expect(j11.ratingMu).toBe(INSERT_DEFAULT.mu);

    expect((await correctMatchTx(db, m2, { kind: "void" }, ids[0], "de novo")).ok).toBe(false);

    // Restaura com o vencedor pelo placar que já estava salvo.
    const back = await correctMatchTx(
      db,
      m2,
      { kind: "correct", maps: [], winner: "B" },
      ids[0],
      "anulei errado",
    );
    expect(back).toMatchObject({ ok: true, before: null, after: "B" });
    await expectConsistent();
  });

  it("MD3: placar incompleto exige o vencedor, e ele precisa bater com o placar", async () => {
    const m = await play(ids.slice(0, 10), "A", "bo3");
    const change = { kind: "correct" as const, maps: [{ order: 2, scoreA: 10, scoreB: 13 }] };
    expect(await correctMatchTx(db, m, change, ids[0], "mapa 2 errado")).toEqual({
      ok: false,
      error: "O placar não define o vencedor: complete o placar ou escolha o vencedor.",
    });
    // 1 x 1 sem terceiro mapa: vale o vencedor informado (como o fallback do servidor).
    const r = await correctMatchTx(db, m, { ...change, winner: "B" }, ids[0], "mapa 2 errado");
    expect(r).toMatchObject({ ok: true, before: "A", after: "B" });
    await expectConsistent();
  });

  it("recusa o que não faz sentido", async () => {
    const m = await play(ids.slice(0, 10), "A");
    const same = { kind: "correct" as const, maps: [{ order: 1, scoreA: 13, scoreB: 5 }] };
    expect(await correctMatchTx(db, m, same, ids[0], "x")).toMatchObject({ ok: false });
    expect(await correctMatchTx(db, m, same, ids[0], "sem mudança")).toEqual({ ok: false, error: "Nada mudou." });
    expect(
      await correctMatchTx(db, m, { kind: "correct", maps: [{ order: 1, scoreA: 13, scoreB: 13 }] }, ids[0], "empate"),
    ).toMatchObject({ ok: false });
    expect(
      await correctMatchTx(db, m, { kind: "correct", maps: [{ order: 1, scoreA: 13, scoreB: null }] }, ids[0], "metade"),
    ).toMatchObject({ ok: false });
    expect(
      await correctMatchTx(db, m, { kind: "correct", maps: [{ order: 1, scoreA: 5, scoreB: 13 }], winner: "A" }, ids[0], "conflito"),
    ).toEqual({ ok: false, error: "O vencedor escolhido não bate com o placar." });
    expect(
      await correctMatchTx(db, m, { kind: "correct", maps: [{ order: 4, scoreA: 5, scoreB: 13 }] }, ids[0], "mapa 4"),
    ).toEqual({ ok: false, error: "Mapa não encontrado." });
    expect(
      await correctMatchTx(db, "00000000-0000-0000-0000-000000000000", { kind: "void" }, ids[0], "nada"),
    ).toEqual({ ok: false, error: "Partida não encontrada." });
    expect(await db.select().from(schema.auditLog)).toHaveLength(0);
  });

  it("temporada encerrada: a classificação congelada é refeita", async () => {
    const s = await openSeasonTx(db, "Temporada 1");
    const seasonId = (s as { id: string }).id;
    const first = await play(ids.slice(0, 10), "A");
    for (let i = 0; i < 4; i++) await play(ids.slice(0, 10), "A");
    expect((await closeSeasonTx(db, seasonId)).ok).toBe(true);
    const season = (await getSeason(db, seasonId))!;
    const winsBefore = new Map((await seasonStandings(db, season)).map((r) => [r.playerId, r.wins]));

    expect((await correctMatchTx(db, first, { kind: "void" }, ids[0], "partida de teste")).ok).toBe(true);
    const rows = await seasonStandings(db, (await getSeason(db, seasonId))!);
    expect(rows).toHaveLength(10);
    expect(rows.every((r) => r.played === 4)).toBe(true);
    // Ninguém ganha vitória com a anulação; quem tinha vitória naquela partida perde uma.
    for (const r of rows) expect(r.wins).toBeLessThanOrEqual(winsBefore.get(r.playerId)!);
    // Com 4 partidas, ninguém atinge o mínimo para o título.
    expect((await getSeason(db, seasonId))!.championId).toBeNull();
  });
});
