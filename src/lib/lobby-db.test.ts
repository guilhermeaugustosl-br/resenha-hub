import { and, asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { joinLobbyTx, leaveLobbyTx, type AnyDb } from "./lobby-db";

let db: AnyDb;
let players: string[];
let lobbyId: string;

async function roster() {
  const lp = schema.lobbyPlayers;
  const rows = await db.select().from(lp).where(eq(lp.lobbyId, lobbyId)).orderBy(asc(lp.joinedAt));
  return { confirmed: rows.filter((r) => !r.waitlist).map((r) => r.playerId), waitlist: rows.filter((r) => r.waitlist).map((r) => r.playerId) };
}
async function status() {
  const [l] = await db.select({ s: schema.lobbies.status }).from(schema.lobbies).where(eq(schema.lobbies.id, lobbyId));
  return l.s;
}

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  players = [];
  for (let i = 0; i < 13; i++) {
    const [p] = await db.insert(schema.players).values({ nickname: `jogador${i}` }).returning({ id: schema.players.id });
    players.push(p.id);
  }
  const [l] = await db.insert(schema.lobbies).values({ createdBy: players[0] }).returning({ id: schema.lobbies.id });
  lobbyId = l.id;
}, 30_000);

describe("lobby no banco (PGlite com as migrações reais)", () => {
  it("10 entram, o lobby lota e os seguintes vão para a fila", async () => {
    for (const p of players.slice(0, 12)) await joinLobbyTx(db, lobbyId, p);
    const r = await roster();
    expect(r.confirmed).toHaveLength(10);
    expect(r.waitlist).toEqual(players.slice(10, 12));
    expect(await status()).toBe("full");
  });

  it("entrar duas vezes não duplica", async () => {
    expect(await joinLobbyTx(db, lobbyId, players[0])).toBe(true);
    expect(await joinLobbyTx(db, lobbyId, players[0])).toBe(false);
    expect((await roster()).confirmed).toEqual([players[0]]);
  });

  it("confirmado sai e o primeiro da fila sobe; lobby continua lotado", async () => {
    for (const p of players.slice(0, 12)) await joinLobbyTx(db, lobbyId, p);
    await leaveLobbyTx(db, lobbyId, players[3]);
    const r = await roster();
    expect(r.confirmed).toHaveLength(10);
    expect(r.confirmed).toContain(players[10]);
    expect(r.confirmed).not.toContain(players[3]);
    expect(r.waitlist).toEqual([players[11]]);
    expect(await status()).toBe("full");
  });

  it("sem fila, quem sai reabre o lobby", async () => {
    for (const p of players.slice(0, 10)) await joinLobbyTx(db, lobbyId, p);
    expect(await status()).toBe("full");
    await leaveLobbyTx(db, lobbyId, players[9]);
    expect(await status()).toBe("open");
  });

  it("não deixa entrar depois que o veto começou", async () => {
    await db.update(schema.lobbies).set({ status: "veto" }).where(eq(schema.lobbies.id, lobbyId));
    expect(await joinLobbyTx(db, lobbyId, players[1])).toBe(false);
    expect(await leaveLobbyTx(db, lobbyId, players[1])).toBe(false);
  });

  it("entradas simultâneas nunca passam de 10 confirmados", async () => {
    await Promise.all(players.map((p) => joinLobbyTx(db, lobbyId, p)));
    const lp = schema.lobbyPlayers;
    const confirmed = await db.select().from(lp).where(and(eq(lp.lobbyId, lobbyId), eq(lp.waitlist, false)));
    expect(confirmed).toHaveLength(10);
    expect((await roster()).waitlist).toHaveLength(3);
  });

  it("o banco recusa nick repetido sem diferenciar maiúsculas", async () => {
    await expect(db.insert(schema.players).values({ nickname: "JOGADOR1" })).rejects.toThrow();
  });

  it("o banco recusa banir o mesmo mapa duas vezes na partida", async () => {
    const [m] = await db.insert(schema.matches).values({ lobbyId, format: "bo1" }).returning({ id: schema.matches.id });
    const [map] = await db.select({ id: schema.maps.id }).from(schema.maps).limit(1);
    await db.insert(schema.vetoActions).values({ matchId: m.id, step: 1, team: "A", kind: "ban", mapId: map.id, actorId: players[0] });
    await expect(
      db.insert(schema.vetoActions).values({ matchId: m.id, step: 2, team: "B", kind: "ban", mapId: map.id, actorId: players[1] }),
    ).rejects.toThrow();
  });
});
