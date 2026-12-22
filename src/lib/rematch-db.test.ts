import { asc, eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { cancelLobbyTx, leaveLobbyTx, refreshCheckinTx, type AnyDb } from "./lobby-db";
import { REMATCH_WINDOW_MS, rematchState, startRematchTx } from "./rematch-db";

let db: AnyDb;
let players: { id: string; nickname: string }[];
let oldId: string;
const T0 = new Date(Math.floor(Date.now() / 60_000) * 60_000);
const min = (n: number) => new Date(T0.getTime() + n * 60_000);

const lobbyOf = async (id: string) =>
  (await db.select().from(schema.lobbies).where(eq(schema.lobbies.id, id)))[0];
const rosterOf = (id: string) =>
  db.select().from(schema.lobbyPlayers).where(eq(schema.lobbyPlayers.lobbyId, id)).orderBy(asc(schema.lobbyPlayers.joinedAt));
async function start(actor = players[0], now = T0) {
  const r = await startRematchTx(db, oldId, actor, now);
  if (!r.ok) throw new Error(r.error);
  return r.lobbyId;
}

// Partida encerrada em T0: 10 jogadores, 2 na fila e 1 de fora.
beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  players = [];
  for (let i = 0; i < 13; i++) {
    const userId = crypto.randomUUID();
    await db.execute(sql`insert into auth.users (id) values (${userId})`);
    const [p] = await db
      .insert(schema.players)
      .values({ nickname: `jogador${i}`, userId, steamId64: `7656119800000${1000 + i}` })
      .returning({ id: schema.players.id, nickname: schema.players.nickname });
    players.push(p);
  }
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: players[0].id, status: "finished", format: "bo3" })
    .returning({ id: schema.lobbies.id });
  oldId = l.id;
  await db.insert(schema.lobbyPlayers).values(
    players.slice(0, 12).map((p, i) => ({
      lobbyId: oldId,
      playerId: p.id,
      waitlist: i >= 10,
      joinedAt: new Date(T0.getTime() - 3_600_000 + i * 1000),
      checkedInAt: T0,
    })),
  );
  await db.insert(schema.matches).values({ lobbyId: oldId, format: "bo3", winner: "A", finishedAt: T0 });
}, 30_000);

describe("Bora mais uma", () => {
  it("abre lobby lotado com os mesmos 10, a fila na ordem e quem chamou já confirmado", async () => {
    const id = await start();
    expect(await lobbyOf(id)).toMatchObject({ status: "full", format: "bo3", rematchOf: oldId, createdBy: players[0].id, scheduledAt: null });
    const r = await rosterOf(id);
    expect(r.map((x) => x.playerId)).toEqual(players.slice(0, 12).map((p) => p.id));
    expect(r.map((x) => x.waitlist)).toEqual([...Array(10).fill(false), true, true]);
    expect(r.filter((x) => x.checkedInAt).map((x) => x.playerId)).toEqual([players[0].id]);
    expect(r.slice(1, 10).every((x) => x.checkinDueAt?.getTime() === min(5).getTime())).toBe(true);
  });

  it("avisa os 9 do check-in e convida quem estava de fora", async () => {
    await start();
    const n = await db.select().from(schema.notifications);
    const checkin = n.filter((x) => x.kind === "checkin_started");
    expect(checkin.map((x) => x.playerId).sort()).toEqual(players.slice(1, 10).map((p) => p.id).sort());
    expect(checkin[0].body).toContain("sem falta");
    expect(n.filter((x) => x.kind === "lobby_open").map((x) => x.playerId)).toEqual([players[12].id]);
  });

  it("quem não confirma perde a vaga para a fila, sem falta", async () => {
    const id = await start();
    const removed = await refreshCheckinTx(db, id, min(6));
    expect(removed).toHaveLength(9);
    expect(await db.select().from(schema.penalties)).toHaveLength(0);
    const r = await rosterOf(id);
    expect(r.map((x) => x.playerId)).toEqual([players[0].id, players[10].id, players[11].id]);
    expect(r.every((x) => !x.waitlist)).toBe(true);
  });

  it("quem não vai jogar sai e o 1º da fila sobe", async () => {
    const id = await start();
    expect(await leaveLobbyTx(db, id, players[3].id, min(1))).toBe(true);
    const r = await rosterOf(id);
    expect(r.find((x) => x.playerId === players[10].id)?.waitlist).toBe(false);
    expect((await lobbyOf(id)).status).toBe("full");
  });

  it("tocar de novo cai no mesmo lobby; cancelado, dá para chamar outra vez", async () => {
    const id = await start();
    expect(await start(players[1])).toBe(id);
    expect(await rematchState(db, oldId, min(1))).toEqual({ nextLobbyId: id, canStart: false });
    await cancelLobbyTx(db, id, players[0].id, min(2));
    expect(await rematchState(db, oldId, min(3))).toEqual({ nextLobbyId: null, canStart: true });
    expect(await start(players[0], min(3))).not.toBe(id);
  });

  it("não vale antes do fim nem muito depois", async () => {
    const late = new Date(T0.getTime() + REMATCH_WINDOW_MS);
    expect((await startRematchTx(db, oldId, players[0], late)).ok).toBe(false);
    expect((await rematchState(db, oldId, late)).canStart).toBe(false);
    await db.update(schema.lobbies).set({ status: "live" }).where(eq(schema.lobbies.id, oldId));
    expect((await startRematchTx(db, oldId, players[0], T0)).ok).toBe(false);
  });

  it("conta desativada fica fora, a fila completa e treino continua treino", async () => {
    await db.update(schema.players).set({ status: "deleted" }).where(eq(schema.players.id, players[4].id));
    await db.update(schema.lobbies).set({ practice: true }).where(eq(schema.lobbies.id, oldId));
    await db.insert(schema.seasons).values({ name: "T1", startsAt: T0, isActive: true });
    const id = await start();
    expect(await lobbyOf(id)).toMatchObject({ practice: true, seasonId: null, status: "full" });
    const r = await rosterOf(id);
    expect(r.map((x) => x.playerId)).not.toContain(players[4].id);
    expect(r.find((x) => x.playerId === players[10].id)?.waitlist).toBe(false);
  });

  it("organizador que não jogou pode chamar, mas não entra no lobby", async () => {
    const id = await start(players[12]);
    const r = await rosterOf(id);
    expect(r.map((x) => x.playerId)).not.toContain(players[12].id);
    expect(r.every((x) => !x.checkedInAt)).toBe(true);
  });
});
