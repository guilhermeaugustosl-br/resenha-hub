import { and, asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import {
  cancelLobbyTx,
  checkInAllTx,
  checkInTx,
  checkinNeedsSync,
  extendCheckinTx,
  joinLobbyTx,
  refreshCheckinIfDue,
  refreshCheckinTx,
  type AnyDb,
} from "./lobby-db";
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

describe("check-in sem travar o lobby (RH-BL-1) e com erro claro (RH-BL-2)", () => {
  async function audit(action: string) {
    return db.select().from(schema.auditLog).where(eq(schema.auditLog.action, action));
  }

  it("abrir a página só escreve quando há prazo para aplicar", async () => {
    await fill(10);
    // Prazos já distribuídos e ninguém atrasado: nada a fazer.
    expect(await checkinNeedsSync(db, lobbyId, min(1))).toBe(false);
    expect(await refreshCheckinIfDue(db, lobbyId, min(1))).toEqual([]);
    // Prazo vencido: aplica.
    expect(await checkinNeedsSync(db, lobbyId, min(6))).toBe(true);
    expect(await refreshCheckinIfDue(db, lobbyId, min(6))).toHaveLength(10);
  });

  it("lobby aberto ou com todos confirmados não precisa de sincronização", async () => {
    await fill(5);
    expect(await checkinNeedsSync(db, lobbyId, min(1))).toBe(false);
    await fill(10);
    for (const p of players.slice(0, 10)) await checkInTx(db, lobbyId, p, min(1));
    expect(await checkinNeedsSync(db, lobbyId, min(30))).toBe(false);
  });

  it("10 check-ins ao mesmo tempo, com as páginas recarregando junto, confirmam todos", async () => {
    await fill(11);
    const results = await Promise.all(
      players.slice(0, 10).flatMap((p) => [
        checkInTx(db, lobbyId, p, min(1)),
        refreshCheckinIfDue(db, lobbyId, min(1)),
      ]),
    );
    expect(results.filter((r) => !Array.isArray(r)).every((r) => (r as { ok: boolean }).ok)).toBe(true);
    const r = await roster();
    expect(r.confirmed.every((x) => x.checkedInAt)).toBe(true);
    expect(r.waitlist).toEqual([players[10]]);
    expect(await audit("lobby.checkin")).toHaveLength(10);
  });

  it("clique duplo não dá erro nem registra duas vezes", async () => {
    await fill(10);
    expect((await checkInTx(db, lobbyId, players[1], min(1))).ok).toBe(true);
    expect((await checkInTx(db, lobbyId, players[1], min(1))).ok).toBe(true);
    expect(await audit("lobby.checkin")).toHaveLength(1);
  });

  it("erros explicam o motivo", async () => {
    await fill(9);
    expect(await checkInTx(db, lobbyId, players[1], min(1))).toEqual({
      ok: false,
      error: "O check-in só vale com o lobby lotado.",
    });
    await fill(11);
    const fila = await checkInTx(db, lobbyId, players[10], min(1));
    expect(fila.ok).toBe(false);
    expect(!fila.ok && fila.error).toMatch(/fila de espera/);
    // Perdeu o prazo: a vaga foi para o próximo da fila.
    for (const p of players.slice(1, 10)) await checkInTx(db, lobbyId, p, min(2));
    const late = await checkInTx(db, lobbyId, players[0], min(6));
    expect(late.ok).toBe(false);
    expect(!late.ok && late.error).toMatch(/não está mais no lobby/);
  });

  it("confirmação pelo organizador fica no audit_log com o autor", async () => {
    await fill(10);
    expect((await checkInTx(db, lobbyId, players[3], min(1), players[0])).ok).toBe(true);
    const [row] = await audit("lobby.checkin_by_organizer");
    expect(row).toMatchObject({ actorId: players[0], entityId: lobbyId, data: { playerId: players[3] } });
    expect(await audit("lobby.checkin")).toHaveLength(0);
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
  it("abandono repetido no mesmo lobby não desconta duas vezes", async () => {
    const falta = { playerId: players[1], reason: "abandon" as const, lobbyId, actorId: players[0] };
    const first = await registerFaltaTx(db, falta);
    expect(first).not.toBeNull();
    expect(await registerFaltaTx(db, falta)).toBeNull();
    // Anulada, pode ser registrada de novo.
    await revokePenaltyTx(db, first!.id, players[0], null);
    expect(await registerFaltaTx(db, falta)).not.toBeNull();
  });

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

describe("confirmar todos (RH-BL-3)", () => {
  it("confirma só quem falta, numa vez, e grava quem confirmou e a lista no audit_log", async () => {
    await fill(11);
    await checkInTx(db, lobbyId, players[1], min(1));
    const antes = (await roster()).confirmed.find((x) => x.playerId === players[1])!.checkedInAt;
    const r = await checkInAllTx(db, lobbyId, players[0], min(2));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.confirmed.sort()).toEqual(players.slice(0, 10).filter((p) => p !== players[1]).sort());
    const depois = await roster();
    expect(depois.confirmed.every((x) => x.checkedInAt)).toBe(true);
    // Quem já tinha confirmado mantém a hora dele; a fila não é confirmada.
    expect(depois.confirmed.find((x) => x.playerId === players[1])!.checkedInAt).toEqual(antes);
    expect(depois.waitlist).toEqual([players[10]]);
    const logs = await db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "lobby.checkin_all_by_organizer"));
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ actorId: players[0], entityId: lobbyId });
    expect((logs[0].data as { playerIds: string[] }).playerIds).toHaveLength(9);
    // Com todo mundo confirmado já dá para montar os times.
    expect((await startBalancingTx(db, lobbyId, Math.random, min(3))).ok).toBe(true);
  });

  it("sem pendentes ou sem lobby lotado, não faz nada", async () => {
    await fill(9);
    expect((await checkInAllTx(db, lobbyId, players[0], min(1))).ok).toBe(false);
    await fill(10);
    await checkInAllTx(db, lobbyId, players[0], min(1));
    const r = await checkInAllTx(db, lobbyId, players[0], min(2));
    expect(r).toEqual({ ok: false, error: "Todo mundo já confirmou." });
  });

  it("quem já estourou o prazo sai e leva falta antes; não volta confirmado", async () => {
    await fill(11);
    for (const p of players.slice(1, 10)) await checkInTx(db, lobbyId, p, min(1));
    // players[0] perdeu o prazo (5 min); o 1º da fila sobe e é confirmado junto.
    const r = await checkInAllTx(db, lobbyId, players[9], min(6));
    expect(r).toEqual({ ok: true, confirmed: [players[10]] });
    const depois = await roster();
    expect(depois.confirmed.map((x) => x.playerId)).not.toContain(players[0]);
    expect(await penaltiesOf(players[0])).toHaveLength(1);
  });
});

describe("cancelar lobby (RH-BL-5)", () => {
  async function matchOf() {
    return (await db.select().from(schema.matches).where(eq(schema.matches.lobbyId, lobbyId)))[0];
  }

  it("com times montados, a partida fica encerrada sem vencedor (não fica órfã)", async () => {
    await fill(10);
    await checkInAllTx(db, lobbyId, players[0], min(1));
    expect((await startBalancingTx(db, lobbyId, Math.random, min(2))).ok).toBe(true);
    expect(await cancelLobbyTx(db, lobbyId, players[0], min(3))).toBe(true);
    const [l] = await db.select().from(schema.lobbies).where(eq(schema.lobbies.id, lobbyId));
    expect(l.status).toBe("cancelled");
    const m = await matchOf();
    expect(m.finishedAt?.getTime()).toBe(min(3).getTime());
    expect(m.winner).toBeNull();
    const [log] = await db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "lobby.cancelled"));
    expect(log).toMatchObject({ actorId: players[0], entityId: lobbyId, data: { status: "balancing", voidedMatchId: m.id } });
    // Cancelar de novo não faz nada.
    expect(await cancelLobbyTx(db, lobbyId, players[0], min(4))).toBe(false);
  });

  it("sem partida, só cancela e registra", async () => {
    await fill(3);
    expect(await cancelLobbyTx(db, lobbyId, players[0], min(1))).toBe(true);
    expect(await matchOf()).toBeUndefined();
    const logs = await db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "lobby.cancelled"));
    expect(logs[0].data).toEqual({ status: "open" });
  });
});

describe("check-in pausado com outra partida rolando (17/12)", () => {
  /** Outro lobby, marcado para `at`, no status dado. */
  async function otherLobby(status: "full" | "balancing" | "veto" | "live" | "finished", at: Date) {
    const [l] = await db
      .insert(schema.lobbies)
      .values({ createdBy: players[0], status, scheduledAt: at })
      .returning({ id: schema.lobbies.id });
    return l.id;
  }
  const setStatus = (id: string, status: "live" | "finished") =>
    db.update(schema.lobbies).set({ status }).where(eq(schema.lobbies.id, id));

  it("caso das 19h/20h: ninguém perde ponto enquanto a outra partida roda, e o prazo começa inteiro depois", async () => {
    // Lobby das 19h ainda em jogo; este é o das 20h (= min(60)).
    const outro = await otherLobby("live", min(0));
    await db.update(schema.lobbies).set({ scheduledAt: min(60) }).where(eq(schema.lobbies.id, lobbyId));
    await fill(11);
    // 19h45 abriria o check-in; 20h10 seria a falta. Pausado: ninguém tem prazo nem sai.
    expect(await refreshCheckinIfDue(db, lobbyId, min(46))).toEqual([]);
    expect(await refreshCheckinTx(db, lobbyId, min(70))).toEqual([]);
    let r = await roster();
    expect(r.confirmed).toHaveLength(10);
    expect(r.confirmed.every((x) => x.checkinDueAt === null)).toBe(true);
    for (const p of players.slice(0, 10)) expect(await penaltiesOf(p)).toHaveLength(0);
    // Dá para confirmar mesmo pausado.
    expect((await checkInTx(db, lobbyId, players[1], min(70))).ok).toBe(true);
    // Mais tempo não faz sentido pausado.
    expect((await extendCheckinTx(db, lobbyId, min(70))).ok).toBe(false);

    // A partida das 19h acabou às 20h20: prazo de 5 min a partir de agora.
    await setStatus(outro, "finished");
    expect(await checkinNeedsSync(db, lobbyId, min(80))).toBe(true);
    expect(await refreshCheckinIfDue(db, lobbyId, min(80))).toEqual([]);
    r = await roster();
    const waiting = r.confirmed.filter((x) => !x.checkedInAt);
    expect(waiting).toHaveLength(9);
    expect(waiting.every((x) => x.checkinDueAt?.getTime() === min(85).getTime())).toBe(true);
  });

  it("partida que começa no meio do check-in zera os prazos de quem falta", async () => {
    const outro = await otherLobby("veto", min(-30));
    await setStatus(outro, "finished");
    await fill(10);
    expect((await roster()).confirmed.every((x) => x.checkinDueAt)).toBe(true);
    await setStatus(outro, "live");
    // Prazo antigo venceu durante a partida: ninguém sai, o prazo some.
    expect(await checkinNeedsSync(db, lobbyId, min(10))).toBe(true);
    expect(await refreshCheckinIfDue(db, lobbyId, min(10))).toEqual([]);
    expect((await roster()).confirmed.every((x) => x.checkinDueAt === null)).toBe(true);
    // Sem prazo e pausado: abrir a página não escreve nada.
    expect(await checkinNeedsSync(db, lobbyId, min(10))).toBe(false);
  });

  it("lobby marcado antes ainda no check-in também segura; o marcado depois não", async () => {
    await db.update(schema.lobbies).set({ scheduledAt: min(0) }).where(eq(schema.lobbies.id, lobbyId));
    await otherLobby("full", min(-60)); // antes: segura
    await fill(10);
    expect((await roster()).confirmed.every((x) => x.checkinDueAt === null)).toBe(true);
  });

  it("lobby lotado marcado depois não pausa este", async () => {
    await otherLobby("full", min(60));
    await fill(10);
    expect((await roster()).confirmed.every((x) => x.checkinDueAt?.getTime() === min(5).getTime())).toBe(true);
  });

  it("lobby esquecido em jogo há mais de 5 h não pausa o check-in", async () => {
    await otherLobby("live", min(-6 * 60));
    await fill(10);
    expect((await roster()).confirmed.every((x) => x.checkinDueAt?.getTime() === min(5).getTime())).toBe(true);
  });
});
