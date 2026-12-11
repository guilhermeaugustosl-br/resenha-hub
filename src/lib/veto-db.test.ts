import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { checkInAll } from "@/test/checkin";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { drawMapsTx, poolIds, resetVetoTx, vetoMoveTx } from "./veto-db";

let db: AnyDb;
let lobbyId: string;
let organizer: string;

const status = async () =>
  (
    await db
      .select({ s: schema.lobbies.status })
      .from(schema.lobbies)
      .where(eq(schema.lobbies.id, lobbyId))
  )[0].s;
const match = async () =>
  (
    await db
      .select()
      .from(schema.matches)
      .where(eq(schema.matches.lobbyId, lobbyId))
  )[0];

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
  organizer = ids[0];
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: organizer, format })
    .returning({ id: schema.lobbies.id });
  lobbyId = l.id;
  for (const p of ids) await joinLobbyTx(db, lobbyId, p);
  await checkInAll(db, lobbyId);
  await startBalancingTx(db, lobbyId, () => 0); // veto começa pelo time A
  await confirmTeamsTx(db, lobbyId);
}

describe("veto no banco (PGlite)", () => {
  beforeEach(async () => setup("bo1"), 30_000);

  it("MD1 completo: capitães alternam, o mapa que sobra vira a partida e o lobby fica em jogo", async () => {
    const m = await match();
    expect(m.vetoStarts).toBe("A");
    const pool = await poolIds(db);
    expect(pool).toHaveLength(7);
    // Capitão B tentando jogar na vez do A
    expect(
      (
        await vetoMoveTx(
          db,
          lobbyId,
          { id: m.captainB!, canOverride: false },
          { mapId: pool[0] },
        )
      ).ok,
    ).toBe(false);
    // Jogador comum não joga
    const [{ playerId: commoner }] = await db
      .select({ playerId: schema.matchPlayers.playerId })
      .from(schema.matchPlayers)
      .where(eq(schema.matchPlayers.matchId, m.id))
      .then((rows) =>
        rows.filter(
          (r) => r.playerId !== m.captainA && r.playerId !== m.captainB,
        ),
      );
    expect(
      (
        await vetoMoveTx(
          db,
          lobbyId,
          { id: commoner, canOverride: false },
          { mapId: pool[0] },
        )
      ).ok,
    ).toBe(false);

    const caps = [m.captainA!, m.captainB!];
    for (let i = 0; i < 6; i++) {
      const r = await vetoMoveTx(
        db,
        lobbyId,
        { id: caps[i % 2], canOverride: false },
        { mapId: pool[i] },
      );
      expect(r.ok).toBe(true);
    }
    expect(await status()).toBe("live");
    const maps = await db
      .select()
      .from(schema.matchMaps)
      .where(eq(schema.matchMaps.matchId, m.id))
      .orderBy(asc(schema.matchMaps.order));
    expect(maps.map((x) => x.mapId)).toEqual([pool[6]]);
    expect((await match()).startedAt).not.toBeNull();
  });

  it("organizador joga pelo capitão ausente e pode recomeçar o veto", async () => {
    const pool = await poolIds(db);
    expect(
      (
        await vetoMoveTx(
          db,
          lobbyId,
          { id: organizer, canOverride: true },
          { mapId: pool[0] },
        )
      ).ok,
    ).toBe(true);
    expect(
      (
        await vetoMoveTx(
          db,
          lobbyId,
          { id: organizer, canOverride: true },
          { mapId: pool[0] },
        )
      ).ok,
    ).toBe(false);
    expect((await resetVetoTx(db, lobbyId)).ok).toBe(true);
    const m = await match();
    expect(
      await db
        .select()
        .from(schema.vetoActions)
        .where(eq(schema.vetoActions.matchId, m.id)),
    ).toHaveLength(0);
  });
});

describe("veto MD3 no banco", () => {
  beforeEach(async () => setup("bo3"), 30_000);

  it("gera 3 mapas com quem escolheu e o lado do time A", async () => {
    const m = await match();
    const pool = await poolIds(db);
    const A = { id: m.captainA!, canOverride: false };
    const B = { id: m.captainB!, canOverride: false };
    const moves: [typeof A, object][] = [
      [A, { mapId: pool[0] }],
      [B, { mapId: pool[1] }],
      [A, { mapId: pool[2] }],
      [B, { side: "T" }],
      [B, { mapId: pool[3] }],
      [A, { side: "CT" }],
      [A, { mapId: pool[4] }],
      [B, { mapId: pool[5] }],
    ];
    for (const [who, mv] of moves)
      expect((await vetoMoveTx(db, lobbyId, who, mv)).ok).toBe(true);
    const maps = await db
      .select()
      .from(schema.matchMaps)
      .where(eq(schema.matchMaps.matchId, m.id))
      .orderBy(asc(schema.matchMaps.order));
    expect(maps.map((x) => [x.mapId, x.pickedBy, x.teamAStartSide])).toEqual([
      [pool[2], "A", "CT"],
      [pool[3], "B", "CT"],
      [pool[6], null, null],
    ]);
    expect(await status()).toBe("live");
  });
});

describe("sorteio de mapas no banco", () => {
  beforeEach(async () => setup("bo3"), 30_000);

  it("sorteia 3 mapas e põe o lobby em jogo", async () => {
    expect((await drawMapsTx(db, lobbyId)).ok).toBe(true);
    const m = await match();
    const maps = await db
      .select()
      .from(schema.matchMaps)
      .where(eq(schema.matchMaps.matchId, m.id));
    expect(maps).toHaveLength(3);
    expect(await status()).toBe("live");
    expect((await drawMapsTx(db, lobbyId)).ok).toBe(false);
  });

  it("não sorteia depois que o veto começou", async () => {
    const m = await match();
    const pool = await poolIds(db);
    await vetoMoveTx(
      db,
      lobbyId,
      { id: m.captainA!, canOverride: false },
      { mapId: pool[0] },
    );
    expect((await drawMapsTx(db, lobbyId)).ok).toBe(false);
    await resetVetoTx(db, lobbyId);
    expect((await drawMapsTx(db, lobbyId)).ok).toBe(true);
  });
});
