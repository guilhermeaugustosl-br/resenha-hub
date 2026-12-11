import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { checkInAll } from "@/test/checkin";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { finishMatchTx, saveMapScoreTx } from "./result-db";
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
    expect(r).toEqual({ ok: true, winner: "A" });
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
});
