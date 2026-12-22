import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { checkInAll } from "@/test/checkin";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { parseEvent, type MatchzyEvent } from "./matchzy";
import { applyMatchzyEvent, configForMatch } from "./matchzy-db";
import { drawMapsTx } from "./veto-db";

let db: AnyDb;
let lobbyId: string;
let ids: string[];
const steam = (i: number) => `765611900000000${String(i).padStart(2, "0")}`;
const ev = (body: object) =>
  (parseEvent(body) as { known: MatchzyEvent }).known;

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  ids = [];
  for (let i = 0; i < 10; i++) {
    const [p] = await db
      .insert(schema.players)
      .values({ nickname: `j${i}`, steamId64: i === 9 ? null : steam(i) })
      .returning({ id: schema.players.id });
    ids.push(p.id);
  }
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: ids[0], format: "bo1" })
    .returning({ id: schema.lobbies.id });
  lobbyId = l.id;
  for (const p of ids) await joinLobbyTx(db, lobbyId, p);
  await checkInAll(db, lobbyId);
  await startBalancingTx(db, lobbyId);
  await confirmTeamsTx(db, lobbyId);
  await drawMapsTx(db, lobbyId);
}, 30_000);

const match = async () =>
  (
    await db
      .select()
      .from(schema.matches)
      .where(eq(schema.matches.lobbyId, lobbyId))
  )[0];

describe("MatchZy no banco (PGlite)", () => {
  it("config exige SteamID de todo mundo", async () => {
    const m = await match();
    const r = await configForMatch(db, m.serverMatchId, "https://x/e", "tok");
    expect(r).toMatchObject({ ok: false, missing: ["j9"] });
  });

  it("jogador de teste sem SteamID fica de fora da config", async () => {
    await db
      .update(schema.players)
      .set({ isTest: true })
      .where(eq(schema.players.id, ids[9]));
    const m = await match();
    const r = await configForMatch(db, m.serverMatchId, "https://x/e", "tok");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const n =
      Object.keys(r.config.team1.players).length +
      Object.keys(r.config.team2.players).length;
    expect(n).toBe(9);
    expect(r.config.players_per_team).toBe(5);
  });

  it("config completa, eventos gravam stats, placar e encerram a partida", async () => {
    await db
      .update(schema.players)
      .set({ steamId64: steam(9) })
      .where(eq(schema.players.id, ids[9]));
    const m = await match();
    const r = await configForMatch(db, m.serverMatchId, "https://x/e", "tok");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.config.matchid).toBe(m.serverMatchId);
    expect(r.config.num_maps).toBe(1);
    expect(Object.keys(r.config.team1.players)).toHaveLength(5);
    expect(r.config.map_sides).toEqual(["knife"]);

    const mp = await db
      .select()
      .from(schema.matchPlayers)
      .where(eq(schema.matchPlayers.matchId, m.id));
    const steamOf = (pid: string) => steam(ids.indexOf(pid));
    const teamPlayers = (team: "A" | "B", kills: number) =>
      mp
        .filter((p) => p.team === team)
        .map((p) => ({
          steamid: steamOf(p.playerId),
          name: "x",
          stats: {
            kills,
            deaths: 10,
            assists: 2,
            damage: kills * 100,
            headshot_kills: 5,
            rounds_played: 20,
            mvp: 1,
          },
        }));

    // round_end chega várias vezes: a última (acumulada) vale.
    for (const k of [5, 20]) {
      expect(
        await applyMatchzyEvent(
          db,
          ev({
            event: "round_end",
            matchid: m.serverMatchId,
            map_number: 0,
            team1: { score: 13, players: teamPlayers("A", k) },
            team2: { score: 7, players: teamPlayers("B", k - 2) },
          }),
        ),
      ).toMatch(/stats de 10 jogadores/);
    }
    // Round atrasado (menos rounds jogados) não apaga o acumulado mais novo.
    const late = teamPlayers("A", 1).map((p) => ({
      ...p,
      stats: { ...p.stats, rounds_played: 3 },
    }));
    await applyMatchzyEvent(
      db,
      ev({
        event: "round_end",
        matchid: m.serverMatchId,
        map_number: 0,
        round_number: 3,
        team1: { score: 2, players: late },
        team2: { score: 1, players: [] },
      }),
    );
    const [live] = await db
      .select()
      .from(schema.matches)
      .where(eq(schema.matches.id, m.id));
    expect([live.liveMap, live.liveRound, live.liveScoreA, live.liveScoreB]).toEqual([1, 20, 13, 7]);
    // Aqui os eventos não passam pelo log da rota, então o map_result não vê o
    // round_end final como aplicado e espera; o round_end final (re)aplicado fecha.
    // O caminho completo pela rota está em matchzy-finish.test.ts.
    expect(
      await applyMatchzyEvent(
        db,
        ev({
          event: "map_result",
          matchid: m.serverMatchId,
          map_number: 0,
          winner: { team: "team1" },
          team1: { score: 13, players: [] },
          team2: { score: 7, players: [] },
        }),
      ),
    ).toMatch(/13 x 7; aguardando o último round do mapa 1/);
    expect(
      await applyMatchzyEvent(
        db,
        ev({
          event: "round_end",
          matchid: m.serverMatchId,
          map_number: 0,
          team1: { score: 13, players: teamPlayers("A", 20) },
          team2: { score: 7, players: teamPlayers("B", 18) },
        }),
      ),
    ).toMatch(/round 20 do mapa 1 .*; partida encerrada, vitória do time A$/);

    const [{ s }] = await db
      .select({ s: schema.lobbies.status })
      .from(schema.lobbies)
      .where(eq(schema.lobbies.id, lobbyId));
    expect(s).toBe("finished");
    const after = await db
      .select()
      .from(schema.matchPlayers)
      .where(eq(schema.matchPlayers.matchId, m.id));
    const a = after.find((p) => p.team === "A")!;
    expect(a.kills).toBe(20);
    expect(Number(a.adr)).toBe(100);
    expect(Number(a.hsPct)).toBe(25);
    expect(a.muAfter).not.toBeNull();

    // series_end chega depois (ou de novo) e não mexe em nada.
    expect(
      await applyMatchzyEvent(
        db,
        ev({
          event: "series_end",
          matchid: m.serverMatchId,
          winner: { team: "team1" },
          team1_series_score: 1,
          team2_series_score: 0,
        }),
      ),
    ).toBe("partida não está em jogo");
    expect(
      await applyMatchzyEvent(
        db,
        ev({
          event: "series_end",
          matchid: 999999,
          winner: { team: "team1" },
          team1_series_score: 1,
          team2_series_score: 0,
        }),
      ),
    ).toBe("partida desconhecida");
  });
});

describe("MatchZy MD3 (PGlite)", () => {
  it("1º mapa não encerra; series_end sem placar do 2º usa o vencedor do servidor", async () => {
    // Recria como MD3.
    await db.update(schema.lobbies).set({ status: "cancelled" }).where(eq(schema.lobbies.id, lobbyId));
    const [l] = await db
      .insert(schema.lobbies)
      .values({ createdBy: ids[0], format: "bo3" })
      .returning({ id: schema.lobbies.id });
    lobbyId = l.id;
    for (const p of ids) await joinLobbyTx(db, lobbyId, p);
    await checkInAll(db, lobbyId);
    await startBalancingTx(db, lobbyId);
    await confirmTeamsTx(db, lobbyId);
    await drawMapsTx(db, lobbyId);
    const m = await match();
    const mapResult = (n: number, a: number, b: number) =>
      ev({
        event: "map_result",
        matchid: m.serverMatchId,
        map_number: n,
        winner: { team: a > b ? "team1" : "team2" },
        team1: { score: a, players: [] },
        team2: { score: b, players: [] },
      });
    expect(await applyMatchzyEvent(db, mapResult(0, 13, 5))).toBe("placar do mapa 1: 13 x 5");
    // O mesmo map_result de novo não muda nada.
    expect(await applyMatchzyEvent(db, mapResult(0, 13, 5))).toBe("placar do mapa 1: 13 x 5");
    // Sem o placar do 2º mapa: espera (aqui 50 ms) e fecha com o vencedor do
    // servidor, sem Rating no RP.
    const out = await applyMatchzyEvent(
      db,
      ev({
        event: "series_end",
        matchid: m.serverMatchId,
        winner: { team: "team1" },
        team1_series_score: 2,
        team2_series_score: 0,
      }),
      { totalMs: 50, stepMs: 10 },
    );
    expect(out).toMatch(/aguardando o placar.*tempo esgotado.*encerrada.*A \(sem Rating/);
    const [after] = await db.select().from(schema.matches).where(eq(schema.matches.id, m.id));
    expect(after.winner).toBe("A");
  });
});
