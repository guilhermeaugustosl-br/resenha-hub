import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { checkInAll } from "@/test/checkin";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { finishMatchTx, roundResultText, saveMapScoreTx } from "./result-db";
import { drawMapsTx } from "./veto-db";

let db: AnyDb;
let lobbyId: string;

async function setup(format: "bo1" | "bo3") {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  const ids: string[] = [];
  for (let i = 0; i < 10; i++) {
    const [p] = await db
      .insert(schema.players)
      .values({ nickname: `j${i}` })
      .returning({ id: schema.players.id });
    ids.push(p.id);
  }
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
}
const match = async () =>
  (
    await db
      .select()
      .from(schema.matches)
      .where(eq(schema.matches.lobbyId, lobbyId))
  )[0];
const status = async () =>
  (
    await db
      .select({ s: schema.lobbies.status })
      .from(schema.lobbies)
      .where(eq(schema.lobbies.id, lobbyId))
  )[0].s;

describe("resultado no banco (PGlite)", () => {
  beforeEach(async () => setup("bo3"), 30_000);

  it("MD3 2 x 0: encerra, atualiza notas e grava histórico", async () => {
    expect((await finishMatchTx(db, lobbyId)).ok).toBe(false); // sem placar
    expect((await saveMapScoreTx(db, lobbyId, 1, 13, 13)).ok).toBe(false); // empate
    expect((await saveMapScoreTx(db, lobbyId, 1, 13, 7)).ok).toBe(true);
    expect((await finishMatchTx(db, lobbyId)).ok).toBe(false); // 1 x 0 ainda
    expect((await saveMapScoreTx(db, lobbyId, 2, 16, 14)).ok).toBe(true);
    const r = await finishMatchTx(db, lobbyId);
    expect(r).toEqual({ ok: true, winner: "A", noRating: null });
    expect(await status()).toBe("finished");
    const m = await match();
    expect(m.winner).toBe("A");
    expect(m.finishedAt).not.toBeNull();

    const mp = await db
      .select()
      .from(schema.matchPlayers)
      .where(eq(schema.matchPlayers.matchId, m.id));
    for (const p of mp) {
      expect(p.muAfter).not.toBeNull();
      if (p.team === "A") expect(p.muAfter!).toBeGreaterThan(p.muBefore);
      else expect(p.muAfter!).toBeLessThan(p.muBefore);
      const [pl] = await db
        .select()
        .from(schema.players)
        .where(eq(schema.players.id, p.playerId));
      expect(pl.ratingMu).toBeCloseTo(p.muAfter!, 10);
    }
    expect(
      await db
        .select()
        .from(schema.ratingHistory)
        .where(eq(schema.ratingHistory.matchId, m.id)),
    ).toHaveLength(10);

    // Não fecha duas vezes nem aceita placar depois.
    expect((await finishMatchTx(db, lobbyId)).ok).toBe(false);
    expect((await saveMapScoreTx(db, lobbyId, 3, 13, 2)).ok).toBe(false);
  });

  it("mapa inexistente é recusado", async () => {
    expect((await saveMapScoreTx(db, lobbyId, 7, 13, 2)).ok).toBe(false);
  });

  it("Impacto ajusta o ganho/perda e grava o fator; sem stats o fator fica nulo", async () => {
    const m = await match();
    const roster = await db
      .select()
      .from(schema.matchPlayers)
      .where(eq(schema.matchPlayers.matchId, m.id));
    const a = roster.filter((r) => r.team === "A");
    const b = roster.filter((r) => r.team === "B");
    const row = (playerId: string, kills: number, deaths: number, mapOrder = 1) => ({
      matchId: m.id,
      mapOrder,
      playerId,
      kills,
      deaths,
      assists: 0,
      damage: kills * 100,
      headshotKills: 0,
      roundsPlayed: mapOrder === 1 ? 20 : 22,
    });
    // a[0] jogou muito, a[1] mal; b[0] jogou muito (perdeu), b[1] mal. O resto sem stats.
    // Os dois mapas têm stats completas (rounds = placar), senão o Rating não entra no RP.
    await db.insert(schema.matchPlayerMapStats).values(
      [1, 2].flatMap((n) => [
        row(a[0].playerId, 30, 8, n),
        row(a[1].playerId, 4, 18, n),
        row(b[0].playerId, 28, 10, n),
        row(b[1].playerId, 3, 19, n),
      ]),
    );
    await saveMapScoreTx(db, lobbyId, 1, 13, 7);
    await saveMapScoreTx(db, lobbyId, 2, 13, 9);
    // O round_end final de cada mapa chegou e foi aplicado (log do MatchZy).
    await db.insert(schema.matchzyEvents).values(
      [
        [1, 20, 13, 7],
        [2, 22, 13, 9],
      ].map(([order, total, x, y]) => ({
        serverMatchId: m.serverMatchId,
        event: "round_end",
        mapNumber: order - 1,
        roundNumber: total - 1,
        bodyHash: `final-${order}`,
        result: roundResultText(total, order, x, y, 4),
      })),
    );
    expect((await finishMatchTx(db, lobbyId)).ok).toBe(true);

    const after = new Map(
      (
        await db
          .select()
          .from(schema.matchPlayers)
          .where(eq(schema.matchPlayers.matchId, m.id))
      ).map((r) => [r.playerId, r]),
    );
    const delta = (id: string) => after.get(id)!.muAfter! - after.get(id)!.muBefore;
    const f = (id: string) => after.get(id)!.perfFactor;
    expect(f(a[0].playerId)!).toBeGreaterThan(1);
    expect(f(a[1].playerId)!).toBeLessThan(1);
    expect(f(a[2].playerId)).toBeNull();
    expect(delta(a[0].playerId)).toBeGreaterThan(delta(a[2].playerId));
    expect(delta(a[1].playerId)).toBeLessThan(delta(a[2].playerId));
    expect(delta(a[1].playerId)).toBeGreaterThan(0); // venceu: nunca perde
    // Perdeu jogando bem: perde menos que quem não tem stats; jogando mal, perde mais.
    expect(delta(b[0].playerId)).toBeGreaterThan(delta(b[2].playerId));
    expect(delta(b[1].playerId)).toBeLessThan(delta(b[2].playerId));
    expect(delta(b[0].playerId)).toBeLessThan(0);
  });
});
