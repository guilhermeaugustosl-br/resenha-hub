import { and, asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { checkInTx, extendCheckinTx, joinLobbyTx, refreshCheckinTx, type AnyDb } from "./lobby-db";
import { startBalancingTx } from "./match-db";
import { commitmentOfOne } from "./commitment-db";
import { registerFaltaTx, revokePenaltyTx } from "./penalties-db";

let db: AnyDb;
let players: string[];
let lobbyId: string;
// Relativo a agora: montar os times usa o relógio real para conferir o check-in.
const T0 = new Date(Math.floor(Date.now() / 60_000) * 60_000);
const min = (n: number) => new Date(T0.getTime() + n * 60_000);

async function roster() {
  const lp = schema.lobbyPlayers;
  const rows = await db.select().from(lp).where(eq(lp.lobbyId, lobbyId)).orderBy(asc(lp.joinedAt));
  return {
    confirmed: rows.filter((r) => !r.waitlist),
    waitlist: rows.filter((r) => r.waitlist).map((r) => r.playerId),
  };
}
async function penaltiesOf(id: string) {
  return db.select().from(schema.penalties).where(eq(schema.penalties.playerId, id)).orderBy(asc(schema.penalties.createdAt));
}
async function fill(n: number, at = T0) {
  for (const p of players.slice(0, n)) await joinLobbyTx(db, lobbyId, p, at);
}

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  players = [];
  for (let i = 0; i < 12; i++) {
    const [p] = await db.insert(schema.players).values({ nickname: `jogador${i}` }).returning({ id: schema.players.id });
    players.push(p.id);
  }
  const [l] = await db.insert(schema.lobbies).values({ createdBy: players[0] }).returning({ id: schema.lobbies.id });
  lobbyId = l.id;
}, 30_000);

describe("check-in (PGlite com as migrações reais)", () => {
  it("lobby lotado abre check-in de 5 min para os 10; fila não corre prazo", async () => {
    await fill(9);
    expect((await roster()).confirmed.every((r) => r.checkinDueAt === null)).toBe(true);
    await fill(11);
    const r = await roster();
    expect(r.confirmed.every((x) => x.checkinDueAt?.getTime() === min(5).getTime())).toBe(true);
    expect(r.waitlist).toEqual([players[10]]);
  });

  it("não dá para montar times antes de todo mundo confirmar", async () => {
    await fill(10);
    // Hora fixa: com a hora real o prazo (T0 + 5 min) já teria vencido.
    expect((await startBalancingTx(db, lobbyId, Math.random, min(1))).ok).toBe(false);
    for (const p of players.slice(0, 10)) expect((await checkInTx(db, lobbyId, p, min(1))).ok).toBe(true);
    expect((await startBalancingTx(db, lobbyId, Math.random, min(2))).ok).toBe(true);
  });

  it("quem não confirma é trocado pelo 1º da fila, que ganha prazo novo, e perde comprometimento", async () => {
    await fill(11);
    for (const p of players.slice(1, 10)) await checkInTx(db, lobbyId, p, min(2));
    const removed = await refreshCheckinTx(db, lobbyId, min(6));
    expect(removed).toEqual([players[0]]);
    const r = await roster();
    expect(r.confirmed.map((x) => x.playerId)).not.toContain(players[0]);
    const promoted = r.confirmed.find((x) => x.playerId === players[10]);
    expect(promoted?.checkinDueAt?.getTime()).toBe(min(11).getTime());
    const [pen] = await penaltiesOf(players[0]);
    expect(pen).toMatchObject({ kind: "warning", reason: "no_show", lobbyId, createdBy: null, endsAt: null });
    expect((await commitmentOfOne(db, players[0])).score).toBe(90);
    // Quem perdeu o prazo não volta confirmando.
    expect((await checkInTx(db, lobbyId, players[0], min(6))).ok).toBe(false);
  });

  it("sem fila, o no-show reabre o lobby e ninguém mais corre prazo", async () => {
    await fill(10);
    for (const p of players.slice(1, 10)) await checkInTx(db, lobbyId, p, min(1));
    await refreshCheckinTx(db, lobbyId, min(6));
    const [l] = await db.select().from(schema.lobbies).where(eq(schema.lobbies.id, lobbyId));
    expect(l.status).toBe("open");
    // Quem entra na vaga ganha prazo; quem já confirmou continua confirmado.
    await joinLobbyTx(db, lobbyId, players[10], min(7));
    const r = await roster();
    expect(r.confirmed.filter((x) => x.checkedInAt).length).toBe(9);
    expect(r.confirmed.find((x) => x.playerId === players[10])?.checkinDueAt?.getTime()).toBe(min(12).getTime());
  });

  it("organizador dá mais tempo", async () => {
    await fill(10);
    expect((await extendCheckinTx(db, lobbyId, min(4))).ok).toBe(true);
    expect(await refreshCheckinTx(db, lobbyId, min(6))).toEqual([]);
    expect((await roster()).confirmed).toHaveLength(10);
  });

  it("lobby marcado para depois: check-in só abre 15 min antes", async () => {
    await db.update(schema.lobbies).set({ scheduledAt: min(60) }).where(eq(schema.lobbies.id, lobbyId));
    await fill(10);
    expect((await roster()).confirmed.every((x) => x.checkinDueAt === null)).toBe(true);
    await refreshCheckinTx(db, lobbyId, min(46));
    expect((await roster()).confirmed.every((x) => x.checkinDueAt?.getTime() === min(65).getTime())).toBe(true);
  });
});

/** Partida encerrada (valendo ou treino) com o jogador, terminando em `at`. */
async function playedMatch(playerId: string, at: Date, practice = false) {
  const [l] = await db.insert(schema.lobbies).values({ createdBy: players[0], practice }).returning({ id: schema.lobbies.id });
  const [m] = await db
    .insert(schema.matches)
    .values({ lobbyId: l.id, format: "bo1", winner: "A", finishedAt: at, practice })
    .returning({ id: schema.matches.id });
  await db.insert(schema.matchPlayers).values({ matchId: m.id, playerId, team: "A", muBefore: 25, sigmaBefore: 8 });
}

describe("Nível de Comprometimento (sem suspensão)", () => {
  it("falta tira pontos, ninguém fica impedido de entrar em lobby", async () => {
    const p = players[5];
    await registerFaltaTx(db, { playerId: p, reason: "no_show", actorId: players[0], now: T0 });
    await registerFaltaTx(db, { playerId: p, reason: "abandon", actorId: players[0], now: T0 });
    const list = await penaltiesOf(p);
    expect(list.map((x) => [x.kind, x.endsAt])).toEqual([
      ["warning", null],
      ["warning", null],
    ]);
    expect(await commitmentOfOne(db, p)).toEqual({ score: 70, faltas: 2 });
    expect(await joinLobbyTx(db, lobbyId, p, min(1))).toBe(true);
  });

  it("partidas valendo depois da falta devolvem pontos; treino não", async () => {
    const p = players[6];
    await playedMatch(p, min(-10)); // antes da falta: não conta
    await registerFaltaTx(db, { playerId: p, reason: "abandon", actorId: players[0], now: T0 });
    expect((await commitmentOfOne(db, p)).score).toBe(80);
    await playedMatch(p, min(10), true);
    expect((await commitmentOfOne(db, p)).score).toBe(80);
    await playedMatch(p, min(20));
    await playedMatch(p, min(30));
    expect((await commitmentOfOne(db, p)).score).toBe(90);
    // Quem nunca faltou tem 100 sem consulta extra.
    expect(await commitmentOfOne(db, players[7])).toEqual({ score: 100, faltas: 0 });
  });

  it("anular a falta devolve os pontos e fica no log", async () => {
    const p = players[6];
    await registerFaltaTx(db, { playerId: p, reason: "no_show", actorId: players[0] });
    const [pen] = await penaltiesOf(p);
    expect((await commitmentOfOne(db, p)).score).toBe(90);
    expect(await revokePenaltyTx(db, pen.id, players[0], "Caiu a luz")).toBe(true);
    expect(await revokePenaltyTx(db, pen.id, players[0], null)).toBe(false);
    expect(await commitmentOfOne(db, p)).toEqual({ score: 100, faltas: 0 });
    const audit = await db
      .select()
      .from(schema.auditLog)
      .where(and(eq(schema.auditLog.entity, "penalties"), eq(schema.auditLog.entityId, pen.id)));
    expect(audit.map((a) => a.action).sort()).toEqual(["falta.anulada", "falta.registrada"]);
  });

  it("suspensão antiga no banco não impede mais de entrar", async () => {
    const p = players[7];
    await db.insert(schema.penalties).values({
      playerId: p,
      kind: "suspension",
      reason: "behavior",
      startsAt: min(-1),
      endsAt: min(60 * 24),
    });
    expect(await joinLobbyTx(db, lobbyId, p, min(1))).toBe(true);
    // Comportamento não é falta de presença: não mexe no comprometimento.
    expect((await commitmentOfOne(db, p)).score).toBe(100);
  });
});

describe("check-in com várias faltas", () => {
  it("todos que estouraram o prazo levam falta, mesmo se o lobby deixar de lotar", async () => {
    await fill(11);
    for (const p of players.slice(3, 10)) await checkInTx(db, lobbyId, p, min(1));
    const removed = await refreshCheckinTx(db, lobbyId, min(6));
    expect(removed.sort()).toEqual(players.slice(0, 3).sort());
    for (const p of players.slice(0, 3)) expect(await penaltiesOf(p)).toHaveLength(1);
    const r = await roster();
    expect(r.confirmed.map((x) => x.playerId)).toContain(players[10]);
    expect(r.confirmed).toHaveLength(8);
    // Lobby reabriu: o promovido não corre prazo até lotar de novo.
    expect(r.confirmed.find((x) => x.playerId === players[10])?.checkinDueAt).toBeNull();
  });
});
