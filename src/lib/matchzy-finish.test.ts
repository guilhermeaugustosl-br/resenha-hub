/**
 * Fim da partida pelo servidor (PR A da auditoria do Rating): só encerra com
 * Rating quando as stats finais estão confirmadas; rendição, W.O. e
 * encerramento pelo admin preservam o resultado, sem Rating no RP.
 */
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { checkInAll } from "@/test/checkin";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { eventMeta, KEEP_PAYLOAD, parseEvent, type MatchzyEvent } from "./matchzy";
import { applyMatchzyEvent, recordMatchzyEvent, setMatchzyEventResult } from "./matchzy-db";
import { finishMatchTx } from "./result-db";
import { drawMapsTx } from "./veto-db";
import type { Team } from "./veto";

let db: AnyDb;
let lobbyId: string;
let ids: string[];
let sid: number;
let roster: { playerId: string; team: Team }[];
const steam = (i: number) => `765611900000001${String(i).padStart(2, "0")}`;
const NO_WAIT = { totalMs: 0, stepMs: 0 };

async function setup(format: "bo1" | "bo3") {
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: ids[0], format })
    .returning({ id: schema.lobbies.id });
  lobbyId = l.id;
  for (const p of ids) await joinLobbyTx(db, lobbyId, p);
  await checkInAll(db, lobbyId);
  await startBalancingTx(db, lobbyId);
  await confirmTeamsTx(db, lobbyId);
  await drawMapsTx(db, lobbyId);
  const m = await match();
  sid = m.serverMatchId;
  roster = await db
    .select({ playerId: schema.matchPlayers.playerId, team: schema.matchPlayers.team })
    .from(schema.matchPlayers)
    .where(eq(schema.matchPlayers.matchId, m.id));
}

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  ids = [];
  for (let i = 0; i < 10; i++) {
    const [p] = await db
      .insert(schema.players)
      .values({ nickname: `p${i}`, steamId64: steam(i) })
      .returning({ id: schema.players.id });
    ids.push(p.id);
  }
  await setup("bo1");
}, 30_000);

const match = async () =>
  (await db.select().from(schema.matches).where(eq(schema.matches.lobbyId, lobbyId)))[0];
const lobbyStatus = async () =>
  (await db.select({ s: schema.lobbies.status }).from(schema.lobbies).where(eq(schema.lobbies.id, lobbyId)))[0].s;
const players = async () =>
  db.select().from(schema.matchPlayers).where(eq(schema.matchPlayers.matchId, (await match()).id));
const historyCount = async () =>
  Number(
    (
      await db
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.ratingHistory)
        .where(eq(schema.ratingHistory.matchId, (await match()).id))
    )[0].n,
  );

/** Igual à rota /api/matchzy/events: grava no log, aplica e anota o resultado. */
async function send(body: object, wait = NO_WAIT): Promise<string> {
  const raw = JSON.stringify(body);
  const meta = eventMeta(body);
  const logged = await recordMatchzyEvent(db, {
    serverMatchId: sid,
    ...meta,
    bodyHash: createHash("sha256").update(raw).digest("hex"),
    payload: KEEP_PAYLOAD.has(meta.event) ? body : null,
  });
  if (!logged) return "repetido";
  const known = (parseEvent(body) as { known: MatchzyEvent }).known;
  const result = await applyMatchzyEvent(db, known, wait);
  await setMatchzyEventResult(db, logged.id, result);
  return result;
}

/** Acumulado do mapa: cada jogador com kills diferentes; rounds = placar (ou o informado). */
function roundEnd(
  map: number,
  a: number,
  b: number,
  o: { rounds?: Record<number, number>; skip?: number[]; scale?: number } = {},
) {
  const total = a + b;
  const team = (t: Team) =>
    roster
      .filter((r) => r.team === t)
      .map((r) => ids.indexOf(r.playerId))
      .filter((i) => !o.skip?.includes(i))
      .map((i) => {
        const kills = Math.round((4 + i * 2) * (o.scale ?? 1) * (total / 20));
        return {
          steamid: steam(i),
          name: `p${i}`,
          stats: {
            kills,
            deaths: Math.max(1, Math.round(total * 0.7) - i),
            assists: 2,
            damage: kills * 90,
            headshot_kills: Math.floor(kills / 3),
            rounds_played: o.rounds?.[i] ?? total,
            "2k": Math.floor(kills / 6),
          },
        };
      });
  return {
    event: "round_end",
    matchid: sid,
    map_number: map - 1,
    round_number: total - 1,
    team1: { score: a, players: team("A") },
    team2: { score: b, players: team("B") },
  };
}
const mapResult = (map: number, a: number, b: number, winner = a > b ? "team1" : "team2") => ({
  event: "map_result",
  matchid: sid,
  map_number: map - 1,
  winner: { side: "3", team: winner },
  team1: { score: a, players: [] },
  team2: { score: b, players: [] },
});
const seriesEnd = (winner: string) => ({
  event: "series_end",
  matchid: sid,
  winner: { side: "3", team: winner },
  team1_series_score: winner === "team1" ? 1 : 0,
  team2_series_score: winner === "team2" ? 1 : 0,
  time_until_restore: 10,
});
const factors = async () => (await players()).map((p) => p.perfFactor);
const later = (ms: number, f: () => Promise<unknown>) =>
  new Promise((r) => setTimeout(() => r(f()), ms));

describe("fim da partida pelo servidor", () => {
  it("A1 ordem normal: último round, map_result fecha com Rating, series_end não faz nada", async () => {
    expect(await send(roundEnd(1, 13, 9))).toMatch(/^round 22 do mapa 1 \(13 x 9\), stats de 10/);
    expect(await lobbyStatus()).toBe("live");
    expect(await send(mapResult(1, 13, 9))).toMatch(/13 x 9; partida encerrada, vitória do time A$/);
    expect((await factors()).every((f) => f !== null)).toBe(true);
    expect(await send(seriesEnd("team1"))).toBe("partida não está em jogo");
    expect(await historyCount()).toBe(10);
  });

  it("A2/A17 map_result → series_end → último round atrasado: espera e fecha no round, com Rating", async () => {
    await send(roundEnd(1, 12, 9)); // penúltimo
    expect(await send(mapResult(1, 13, 9))).toMatch(/aguardando o último round do mapa 1/);
    expect(await lobbyStatus()).toBe("live");
    const [endMsg, roundMsg] = await Promise.all([
      send(seriesEnd("team1"), { totalMs: 5_000, stepMs: 20 }),
      later(150, () => send(roundEnd(1, 13, 9))),
    ]);
    expect(roundMsg).toMatch(/round 22 .*; partida encerrada, vitória do time A$/);
    expect(endMsg).toBe("partida já encerrada");
    const ps = await players();
    expect(ps.every((p) => p.perfFactor !== null)).toBe(true);
    // As stats gravadas incluem o último round.
    const s = await db.select().from(schema.matchPlayerMapStats);
    expect(Math.max(...s.map((r) => r.roundsPlayed))).toBe(22);
    expect(await historyCount()).toBe(10);
  });

  it("A3 series_end → map_result → último round: fecha só no round", async () => {
    await send(roundEnd(1, 12, 9));
    const [endMsg] = await Promise.all([
      send(seriesEnd("team1"), { totalMs: 5_000, stepMs: 20 }),
      later(100, async () => {
        expect(await send(mapResult(1, 13, 9))).toMatch(/aguardando o último round/);
        expect(await lobbyStatus()).toBe("live");
        return later(100, () => send(roundEnd(1, 13, 9)));
      }),
    ]);
    expect(endMsg).toBe("partida já encerrada");
    expect(await lobbyStatus()).toBe("finished");
    expect((await factors()).every((f) => f !== null)).toBe(true);
  });

  it("A4 map_result e último round ao mesmo tempo: encerra uma vez só", async () => {
    await send(roundEnd(1, 12, 9));
    const out = await Promise.all([send(mapResult(1, 13, 9)), send(roundEnd(1, 13, 9))]);
    expect(out.filter((o) => o.includes("partida encerrada"))).toHaveLength(1);
    expect(await historyCount()).toBe(10);
    expect((await factors()).every((f) => f !== null)).toBe(true);
  });

  it("A4b map_result e series_end ao mesmo tempo, com stats completas: encerra uma vez, RP aplicado uma vez", async () => {
    await send(roundEnd(1, 13, 9));
    const before = await players();
    const out = await Promise.all([
      send(mapResult(1, 13, 9)),
      send(seriesEnd("team1"), { totalMs: 2_000, stepMs: 20 }),
    ]);
    expect(out.filter((o) => o.includes("partida encerrada"))).toHaveLength(1);
    expect(await historyCount()).toBe(10);
    const after = await players();
    // Cada um tem um único μ depois, calculado a partir do μ de antes (sem dupla atualização).
    for (const p of after) {
      expect(p.muBefore).toBe(before.find((b) => b.playerId === p.playerId)!.muBefore);
      const [pl] = await db.select().from(schema.players).where(eq(schema.players.id, p.playerId));
      expect(pl.ratingMu).toBe(p.muAfter);
    }
  });

  it("A5 último round nunca chega e o organizador encerra: só o resultado, sem Rating", async () => {
    await send(roundEnd(1, 12, 9));
    expect(await send(mapResult(1, 13, 9))).toMatch(/aguardando/);
    const r = await finishMatchTx(db, lobbyId);
    expect(r).toMatchObject({ ok: true, winner: "A", noRating: "incompleta" });
    expect((await factors()).every((f) => f === null)).toBe(true);
    expect((await players()).every((p) => p.muAfter !== null)).toBe(true);
  });

  it("A6 rendição por votação em 8 x 3 com os 11 rounds gravados: resultado vale, sem Rating", async () => {
    await send(roundEnd(1, 8, 3));
    const msg = await send(mapResult(1, 8, 3)); // MatchZy: vencedor = quem tem mais rounds
    expect(msg).toMatch(/encerrada, vitória do time A \(sem Rating no RP: encerramento antecipado\)/);
    const ps = await players();
    expect(ps.every((p) => p.perfFactor === null)).toBe(true);
    const a = ps.filter((p) => p.team === "A");
    expect(a.every((p) => p.muAfter! > p.muBefore)).toBe(true); // o resultado coletivo foi preservado
    expect((await match()).winner).toBe("A");
  });

  it("A7 rendição com o último round jogado atrasado: espera o round e fecha como antecipada", async () => {
    await send(roundEnd(1, 8, 2));
    expect(await send(mapResult(1, 8, 3))).toMatch(/aguardando o último round/);
    expect(await send(roundEnd(1, 8, 3))).toMatch(/antecipado/);
    expect((await factors()).every((f) => f === null)).toBe(true);
  });

  it("A8 prorrogação 16 x 14 completa: fim normal, com Rating", async () => {
    await send(roundEnd(1, 16, 14));
    expect(await send(mapResult(1, 16, 14))).toMatch(/vitória do time A$/);
    expect((await factors()).every((f) => f !== null)).toBe(true);
  });

  it("A11 evento repetido e round depois do fim não mudam nada", async () => {
    const body = roundEnd(1, 13, 9);
    await send(body);
    expect(await send(body)).toBe("repetido");
    await send(mapResult(1, 13, 9));
    const before = await players();
    expect(await send(mapResult(1, 13, 9))).toBe("repetido");
    expect(await send(roundEnd(1, 13, 9, { scale: 3 }))).toBe("partida não está em jogo");
    expect(await players()).toEqual(before);
    expect(await historyCount()).toBe(10);
  });

  it("A15 stats no total, mas o round_end final falhou no log: não encerra", async () => {
    const body = roundEnd(1, 13, 9);
    const logged = await recordMatchzyEvent(db, {
      serverMatchId: sid,
      ...eventMeta(body),
      bodyHash: "falhou-teste",
      payload: body,
    });
    // Stats gravadas, mas a aplicação do evento terminou em erro.
    await applyMatchzyEvent(db, (parseEvent(roundEnd(1, 12, 9)) as { known: MatchzyEvent }).known);
    await db.update(schema.matchPlayerMapStats).set({ roundsPlayed: 22 });
    await setMatchzyEventResult(db, logged!.id, "erro: teste", true);
    expect(await send(mapResult(1, 13, 9))).toMatch(/aguardando o último round/);
    expect(await lobbyStatus()).toBe("live");
  });

  it("A16 round do meio perdido, último recebido: completa, com Rating", async () => {
    await send(roundEnd(1, 5, 3));
    await send(roundEnd(1, 13, 9)); // rounds 9 a 21 nunca chegaram
    expect(await send(mapResult(1, 13, 9))).toMatch(/vitória do time A$/);
    expect((await factors()).every((f) => f !== null)).toBe(true);
  });

  it("A18 series_end chega e o último round nunca vem: depois da espera, fecha sem Rating", async () => {
    await send(roundEnd(1, 12, 9));
    await send(mapResult(1, 13, 9));
    const msg = await send(seriesEnd("team1"), { totalMs: 100, stepMs: 20 });
    expect(msg).toMatch(/tempo esgotado: partida encerrada, vitória do time A \(sem Rating no RP: faltaram stats/);
    expect((await factors()).every((f) => f === null)).toBe(true);
    expect(await historyCount()).toBe(10);
  });

  it("A19 W.O. para o time que estava perdendo: vale o vencedor do servidor, sem Rating", async () => {
    await send(roundEnd(1, 8, 3));
    const msg = await send(mapResult(1, 8, 3, "team2"));
    expect(msg).toMatch(/vitória do time B \(sem Rating no RP: encerramento antecipado\)/);
    expect((await match()).winner).toBe("B");
    expect((await factors()).every((f) => f === null)).toBe(true);
  });

  it("A20 cancelamento pelo admin (vencedor none): não encerra nem dá RP", async () => {
    await send(roundEnd(1, 8, 3));
    expect(await send(mapResult(1, 8, 3, "none"))).toMatch(/sem vencedor .*placar não gravado/);
    expect(await send(seriesEnd("none"), { totalMs: 100, stepMs: 20 })).toMatch(/cancelada/);
    expect(await lobbyStatus()).toBe("live");
    expect(await historyCount()).toBe(0);
    expect((await match()).winner).toBeNull();
  });

  it("A21 series_end sem map_result: espera o placar e fecha com o vencedor do servidor, sem Rating", async () => {
    await send(roundEnd(1, 13, 9));
    const msg = await send(seriesEnd("team1"), { totalMs: 100, stepMs: 20 });
    expect(msg).toMatch(/aguardando o placar.*tempo esgotado.*vitória do time A \(sem Rating/);
    expect((await factors()).every((f) => f === null)).toBe(true);
  });

  it("A23 jogador que saiu antes do fim (fora do último round_end): partida completa, com Rating", async () => {
    const leaver = ids.indexOf(roster[0].playerId);
    await send(roundEnd(1, 6, 4)); // ele ainda estava
    await send(roundEnd(1, 13, 9, { skip: [leaver] }));
    expect(await send(mapResult(1, 13, 9))).toMatch(/vitória do time [AB]$/);
    const ps = await players();
    expect(ps.every((p) => p.perfFactor !== null)).toBe(true);
    const [mine] = await db
      .select()
      .from(schema.matchPlayerMapStats)
      .where(eq(schema.matchPlayerMapStats.playerId, roster[0].playerId));
    expect(mine.roundsPlayed).toBe(10); // ficou com o acumulado de quando saiu
  });
});

describe("fim da partida pelo servidor: MD3", () => {
  beforeEach(async () => {
    await db.update(schema.lobbies).set({ status: "cancelled" }).where(eq(schema.lobbies.id, lobbyId));
    await setup("bo3");
  }, 30_000);

  it("A9/A10 MD3 2 x 0: o 1º mapa não encerra; fecha no 2º com Rating; o 3º não conta", async () => {
    await send(roundEnd(1, 13, 5));
    expect(await send(mapResult(1, 13, 5))).toBe("placar do mapa 1: 13 x 5");
    expect(await lobbyStatus()).toBe("live");
    await send(roundEnd(2, 13, 11));
    expect(await send(mapResult(2, 13, 11))).toMatch(/vitória do time A$/);
    expect((await factors()).every((f) => f !== null)).toBe(true);
  });

  it("MD3 com o 1º mapa sem o último round: fecha só quando ele chega", async () => {
    await send(roundEnd(1, 12, 5));
    await send(mapResult(1, 13, 5));
    await send(roundEnd(2, 13, 11));
    expect(await send(mapResult(2, 13, 11))).toMatch(/aguardando o último round do mapa 1/);
    expect(await send(roundEnd(1, 13, 5))).toMatch(/partida encerrada, vitória do time A$/);
  });
});
