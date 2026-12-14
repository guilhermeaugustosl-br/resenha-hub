import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { joinLobbyTx, leaveLobbyTx, type AnyDb } from "./lobby-db";
import { checkInAll } from "@/test/checkin";
import {
  confirmTeamsTx,
  reshuffleTx,
  setCaptainTx,
  startBalancingTx,
  swapPlayersTx,
  undoBalancingTx,
} from "./match-db";

let db: AnyDb;
let players: string[];
let lobbyId: string;

const lobbyStatus = async () =>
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
const teams = async (matchId: string) => {
  const rows = await db
    .select()
    .from(schema.matchPlayers)
    .where(eq(schema.matchPlayers.matchId, matchId));
  return {
    a: rows.filter((r) => r.team === "A").map((r) => r.playerId),
    b: rows.filter((r) => r.team === "B").map((r) => r.playerId),
  };
};

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  players = [];
  for (let i = 0; i < 11; i++) {
    const [p] = await db
      .insert(schema.players)
      .values({ nickname: `jogador${i}`, ratingMu: 15 + i * 2, ratingSigma: 3 })
      .returning({ id: schema.players.id });
    players.push(p.id);
  }
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: players[0], format: "bo3" })
    .returning({ id: schema.lobbies.id });
  lobbyId = l.id;
}, 30_000);

async function fill(n = 10) {
  for (const p of players.slice(0, n)) await joinLobbyTx(db, lobbyId, p);
  await checkInAll(db, lobbyId);
}

describe("montar times (PGlite com as migrações reais)", () => {
  it("só monta com o lobby lotado", async () => {
    await fill(9);
    const r = await startBalancingTx(db, lobbyId);
    expect(r.ok).toBe(false);
    expect(await lobbyStatus()).toBe("open");
  });

  it("lobby lotado vira partida 5x5 equilibrada, com capitães e quem começa o veto", async () => {
    await fill(11); // 1 na fila não entra na partida
    const r = await startBalancingTx(db, lobbyId, () => 0.2);
    expect(r.ok).toBe(true);
    expect(await lobbyStatus()).toBe("balancing");
    const m = await match();
    expect(m.format).toBe("bo3");
    expect(Math.abs(m.predictedWinA! - 0.5)).toBeLessThan(0.1); // notas ímpares: 50% exato é impossível aqui
    const t = await teams(m.id);
    expect(t.a).toHaveLength(5);
    expect(t.b).toHaveLength(5);
    expect([...t.a, ...t.b]).not.toContain(players[10]);
    expect(t.a).toContain(m.captainA);
    expect(t.b).toContain(m.captainB);
    expect(m.vetoStarts).toMatch(/^[AB]$/);
    // Lista travada: ninguém entra nem sai durante a montagem.
    expect(await leaveLobbyTx(db, lobbyId, players[0])).toBe(false);
    // Não cria segunda partida.
    expect((await startBalancingTx(db, lobbyId)).ok).toBe(false);
  });

  it("trocar jogadores mantém 5x5 e recalcula a chance; capitão não troca de time", async () => {
    await fill();
    await startBalancingTx(db, lobbyId, () => 0);
    const m = await match();
    const t = await teams(m.id);
    const fromA = t.a.find((id) => id !== m.captainA)!;
    const fromB = t.b.find((id) => id !== m.captainB)!;
    // Capitão não muda de time (os dois nunca caem juntos).
    const cap = await swapPlayersTx(db, lobbyId, m.captainA!, fromB);
    expect(cap).toMatchObject({ ok: false });
    expect((await swapPlayersTx(db, lobbyId, fromA, m.captainB!)).ok).toBe(false);
    expect((await swapPlayersTx(db, lobbyId, fromA, fromB)).ok).toBe(true);
    const m2 = await match();
    const t2 = await teams(m.id);
    expect(t2.a).toHaveLength(5);
    expect(t2.b).toContain(fromA);
    expect([m2.captainA, m2.captainB]).toEqual([m.captainA, m.captainB]);
    expect(m2.predictedWinA).not.toBe(m.predictedWinA);
    // Dois do mesmo time não trocam.
    expect((await swapPlayersTx(db, lobbyId, t2.a[0], t2.a[1])).ok).toBe(false);
  });

  it("capitães escolhidos pelo dono ficam em times opostos, também ao sortear de novo", async () => {
    await fill();
    // Os dois mais fortes: ficam separados sempre, qualquer que seja o sorteio.
    const caps = [players[9], players[8]] as const;
    for (let seed = 0; seed < 5; seed++) {
      let i = seed;
      const random = () => ((i = (i * 9301 + 49297) % 233280) / 233280);
      if (seed > 0) expect((await undoBalancingTx(db, lobbyId)).ok).toBe(true);
      expect((await startBalancingTx(db, lobbyId, random, new Date(), caps)).ok).toBe(true);
      const m = await match();
      const t = await teams(m.id);
      expect(t.a.includes(caps[0])).not.toBe(t.a.includes(caps[1]));
      expect(new Set([m.captainA, m.captainB])).toEqual(new Set(caps));
      expect(t.a).toContain(m.captainA);
      expect(t.b).toContain(m.captainB);
      expect((await reshuffleTx(db, lobbyId, random)).ok).toBe(true);
      const m2 = await match();
      const t2 = await teams(m.id);
      expect(new Set([m2.captainA, m2.captainB])).toEqual(new Set(caps));
      expect(t2.a).toContain(m2.captainA);
      expect(t2.b).toContain(m2.captainB);
    }
  });

  it("capitães: dois diferentes e do lobby", async () => {
    await fill();
    expect(await startBalancingTx(db, lobbyId, Math.random, new Date(), [players[1], players[1]])).toEqual({
      ok: false,
      error: "Escolha dois capitães diferentes.",
    });
    // players[10] está na fila, não entre os 10 confirmados.
    expect((await startBalancingTx(db, lobbyId, Math.random, new Date(), [players[1], players[10]])).ok).toBe(false);
    expect(await match()).toBeUndefined();
  });

  it("capitão, sortear de novo, confirmar e desfazer", async () => {
    await fill();
    await startBalancingTx(db, lobbyId);
    const m = await match();
    const t = await teams(m.id);
    const other = t.b.find((id) => id !== m.captainB)!;
    expect((await setCaptainTx(db, lobbyId, other)).ok).toBe(true);
    expect((await match()).captainB).toBe(other);
    expect((await setCaptainTx(db, lobbyId, players[10])).ok).toBe(false);

    expect((await reshuffleTx(db, lobbyId)).ok).toBe(true);
    const t3 = await teams(m.id);
    expect(t3.a.length + t3.b.length).toBe(10);

    expect((await undoBalancingTx(db, lobbyId)).ok).toBe(true);
    expect(await lobbyStatus()).toBe("full");
    expect(await match()).toBeUndefined();

    await startBalancingTx(db, lobbyId);
    expect((await confirmTeamsTx(db, lobbyId)).ok).toBe(true);
    expect(await lobbyStatus()).toBe("veto");
    expect((await undoBalancingTx(db, lobbyId)).ok).toBe(false);
  });
});
