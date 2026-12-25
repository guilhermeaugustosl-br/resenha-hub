import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { checkInAll } from "@/test/checkin";
import { draftPickTx, draftView, resetParityTx, submitParityTx } from "./draft-db";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, reshuffleTx, startBalancingTx, swapPlayersTx, undoBalancingTx } from "./match-db";

let db: AnyDb;
let lobbyId: string;
let ids: string[];
let capA: string;
let capB: string;

const match = async () => (await db.select().from(schema.matches).where(eq(schema.matches.lobbyId, lobbyId)))[0];
const draft = async () => (await db.select().from(schema.matchDrafts))[0];
/** Escolha feita com a tela em dia (ou com o que a pessoa via, em `seen`). */
const seenNow = async () => ({ matchId: (await match()).id, pickNo: (await db.select().from(schema.matchDraftPicks)).length + 1 });
const pick = async (captain: string, playerId: string, seen?: { matchId: string; pickNo: number }) =>
  draftPickTx(db, lobbyId, captain, { playerId, ...(seen ?? (await seenNow())) });
const teamOf = async (t: "A" | "B") =>
  (await db.select().from(schema.matchPlayers).where(eq(schema.matchPlayers.team, t))).map((r) => r.playerId);

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  ids = [];
  for (let i = 0; i < 11; i++) {
    const [p] = await db.insert(schema.players).values({ nickname: `j${i}` }).returning({ id: schema.players.id });
    ids.push(p.id);
  }
  const [l] = await db.insert(schema.lobbies).values({ createdBy: ids[0] }).returning({ id: schema.lobbies.id });
  lobbyId = l.id;
  for (const p of ids) await joinLobbyTx(db, lobbyId, p); // o 11º vai para a fila
  await checkInAll(db, lobbyId);
  [capA, capB] = [ids[1], ids[2]];
  // random 0 → par fica com o time A
  const r = await startBalancingTx(db, lobbyId, () => 0, new Date(), [capA, capB], "draft");
  expect(r.ok).toBe(true);
}, 30_000);

describe("draft dos capitães (PGlite)", () => {
  it("começa só com os capitães e no par ou ímpar", async () => {
    const m = await match();
    expect(m.teamMode).toBe("draft");
    expect(await teamOf("A")).toEqual([capA]);
    expect(await teamOf("B")).toEqual([capB]);
    expect(await draft()).toMatchObject({ phase: "parity", evenTeam: "A", round: 1 });
  });

  it("par ou ímpar: sigilo até os dois, uma escolha só, só capitão, backend calcula", async () => {
    expect((await submitParityTx(db, lobbyId, ids[3], 2)).ok).toBe(false); // não é capitão
    expect((await submitParityTx(db, lobbyId, capA, 6)).ok).toBe(false); // fora de 1 a 5
    expect((await submitParityTx(db, lobbyId, capA, 2)).ok).toBe(true);
    // Tabela pública não tem o número ainda; a visão do capitão B não vê o do A.
    expect(await draft()).toMatchObject({ chosenA: true, chosenB: false, numberA: null, numberB: null });
    const viewB = await draftView(db, (await match()).id, "B");
    expect(viewB?.numbers).toBeNull();
    expect(viewB?.myNumber).toBeNull();
    expect((await draftView(db, (await match()).id, "A"))?.myNumber).toBe(2);
    expect((await submitParityTx(db, lobbyId, capA, 3)).ok).toBe(false); // não muda depois de mandar
    const r = await submitParityTx(db, lobbyId, capB, 3); // 2 + 3 = 5, ímpar → B (A é par)
    expect(r).toMatchObject({ ok: true, revealed: true });
    expect(await draft()).toMatchObject({ phase: "picking", numberA: 2, numberB: 3, firstPick: "B" });
    expect((await submitParityTx(db, lobbyId, capA, 1)).ok).toBe(false); // revelado: trancado
  });

  it("soma par: vence quem ficou com par", async () => {
    await submitParityTx(db, lobbyId, capA, 4);
    await submitParityTx(db, lobbyId, capB, 2);
    expect((await draft()).firstPick).toBe("A");
  });

  it("reiniciar o sorteio só antes da 1ª escolha, com nova rodada", async () => {
    await submitParityTx(db, lobbyId, capA, 1);
    expect((await resetParityTx(db, lobbyId, ids[0])).ok).toBe(true);
    expect(await draft()).toMatchObject({ round: 2, chosenA: false, phase: "parity" });
    expect((await submitParityTx(db, lobbyId, capA, 5)).ok).toBe(true); // nova rodada aceita
    await submitParityTx(db, lobbyId, capB, 5);
    await pick(capA, ids[3]);
    expect((await resetParityTx(db, lobbyId, ids[0])).ok).toBe(false);
    const audits = await db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "draft.parity_reset"));
    expect(audits).toHaveLength(1);
  });

  it("escolhas alternadas, validações, cliques simultâneos e times completos", async () => {
    await submitParityTx(db, lobbyId, capA, 1);
    await submitParityTx(db, lobbyId, capB, 1); // par → A começa
    expect((await pick(capB, ids[3])).ok).toBe(false); // não é a vez do B
    expect((await pick(ids[4], ids[3])).ok).toBe(false); // não é capitão
    expect((await pick(capA, ids[10])).ok).toBe(false); // está na fila, não no lobby
    expect((await pick(capA, capB)).ok).toBe(false); // já é do outro time
    // Dois cliques ao mesmo tempo do capitão A: só um vale.
    const both = await Promise.all([pick(capA, ids[3]), pick(capA, ids[4])]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect((await pick(capB, ids[3])).ok).toBe(false); // duplicado
    const left = [ids[0], ...ids.slice(3, 10)];
    // Termina alternando B, A, B...
    const picked = new Set((await db.select().from(schema.matchDraftPicks)).map((p) => p.playerId));
    let turn: "A" | "B" = "B";
    for (const p of left) {
      if (picked.has(p)) continue;
      const r = await pick(turn === "A" ? capA : capB, p);
      expect(r.ok).toBe(true);
      turn = turn === "A" ? "B" : "A";
    }
    expect(await draft()).toMatchObject({ phase: "done" });
    expect(await teamOf("A")).toHaveLength(5);
    expect(await teamOf("B")).toHaveLength(5);
    const picks = await db.select().from(schema.matchDraftPicks);
    expect(picks.map((p) => p.team).join("")).toBe("ABABABAB");
    expect((await match()).predictedWinA).not.toBeNull();
    expect((await db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "draft.pick")))).toHaveLength(8);
    // Organizador não reembaralha nem troca um time do draft; confirmar funciona.
    expect((await reshuffleTx(db, lobbyId)).ok).toBe(false);
    expect((await swapPlayersTx(db, lobbyId, ids[3], ids[5])).ok).toBe(false);
    expect((await confirmTeamsTx(db, lobbyId)).ok).toBe(true);
  });

  it("pedido atrasado do capitão não vale na vez seguinte dele", async () => {
    await submitParityTx(db, lobbyId, capA, 1);
    await submitParityTx(db, lobbyId, capB, 1); // par → A começa
    const first = await seenNow();
    expect((await pick(capA, ids[3], first)).ok).toBe(true);
    // Repetido enquanto é a vez do B, e de novo quando volta a ser a vez do A.
    expect(await pick(capA, ids[5], first)).toMatchObject({ ok: false, error: "Não é a sua vez." });
    expect((await pick(capB, ids[4])).ok).toBe(true);
    expect(await pick(capA, ids[5], first)).toMatchObject({ ok: false, error: expect.stringContaining("chegou atrasada") });
    // Nada foi gravado, e a escolha feita agora vale.
    expect(await db.select().from(schema.matchDraftPicks)).toHaveLength(2);
    expect(await db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "draft.pick"))).toHaveLength(2);
    expect(await teamOf("A")).not.toContain(ids[5]);
    expect((await pick(capA, ids[5])).ok).toBe(true);
  });

  it("pedido de um draft desfeito não vale no draft novo", async () => {
    await submitParityTx(db, lobbyId, capA, 1);
    await submitParityTx(db, lobbyId, capB, 1);
    const old = await seenNow();
    await undoBalancingTx(db, lobbyId);
    expect((await startBalancingTx(db, lobbyId, () => 0, new Date(), [capA, capB], "draft")).ok).toBe(true);
    await submitParityTx(db, lobbyId, capA, 1);
    await submitParityTx(db, lobbyId, capB, 1); // o time A começa de novo
    expect(await pick(capA, ids[3], old)).toMatchObject({ ok: false, error: expect.stringContaining("chegou atrasada") });
    expect((await pick(capA, ids[3])).ok).toBe(true);
  });

  it("não confirma times com o draft pela metade", async () => {
    expect((await confirmTeamsTx(db, lobbyId)).ok).toBe(false);
    const [l] = await db.select().from(schema.lobbies).where(and(eq(schema.lobbies.id, lobbyId)));
    expect(l.status).toBe("balancing");
  });
});
