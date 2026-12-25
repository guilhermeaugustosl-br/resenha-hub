import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { checkInAll } from "@/test/checkin";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import {
  drawMapsTx,
  poolIds,
  refreshVetoTx,
  resetVetoTx,
  setVetoTimerTx,
  vetoMoveTx,
} from "./veto-db";
import { FIRST_TURN_BONUS_SECONDS, turnId, type Move } from "./veto";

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

/** Jogada de quem está com a tela em dia: vai com a vez que está aberta agora. */
const play = async (
  _db: AnyDb,
  id: string,
  actor: { id: string },
  move: Move,
  now?: Date,
) =>
  vetoMoveTx(_db, id, actor, { ...move, turn: turnId((await match()).vetoTurnStartedAt) }, now);

describe("veto no banco (PGlite)", () => {
  beforeEach(async () => setup("bo1"), 30_000);

  it("MD1 completo: capitães alternam, o mapa que sobra vira a partida e o lobby fica em jogo", async () => {
    const m = await match();
    expect(m.vetoStarts).toBe("A");
    const pool = await poolIds(db);
    // Pool desde 14/12/2026: Active Duty + Cobblestone, Overpass e Vertigo.
    expect(pool).toHaveLength(10);
    // Capitão B tentando jogar na vez do A
    expect(
      (
        await play(
          db,
          lobbyId,
          { id: m.captainB! },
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
        await play(
          db,
          lobbyId,
          { id: commoner },
          { mapId: pool[0] },
        )
      ).ok,
    ).toBe(false);

    const caps = [m.captainA!, m.captainB!];
    for (let i = 0; i < pool.length - 1; i++) {
      const r = await play(
        db,
        lobbyId,
        { id: caps[i % 2] },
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
    expect(maps.map((x) => x.mapId)).toEqual([pool[pool.length - 1]]);
    expect((await match()).startedAt).not.toBeNull();
  });

  it("só os capitães jogam: organizador/admin não joga pelo capitão ausente; pode recomeçar o veto", async () => {
    const pool = await poolIds(db);
    const m = await match();
    const [admin] = await db
      .insert(schema.players)
      .values({ nickname: "admin", role: "admin" })
      .returning({ id: schema.players.id });
    // Organizador que não é capitão e admin de fora: ninguém joga pelo time da vez.
    const notCaptain = [organizer, admin.id].filter(
      (id) => id !== m.captainA && id !== m.captainB,
    );
    for (const id of notCaptain) {
      const r = await play(db, lobbyId, { id }, { mapId: pool[0] });
      expect(r).toEqual({ ok: false, error: "Só os capitães fazem o veto." });
    }
    // Capitão do outro time também não joga fora da vez.
    expect((await play(db, lobbyId, { id: m.captainB! }, { mapId: pool[0] })).ok).toBe(false);
    expect((await play(db, lobbyId, { id: m.captainA! }, { mapId: pool[0] })).ok).toBe(true);
    expect((await resetVetoTx(db, lobbyId)).ok).toBe(true);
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
    const A = { id: m.captainA! };
    const B = { id: m.captainB! };
    const moves: [typeof A, object][] = [
      [A, { mapId: pool[0] }],
      [B, { mapId: pool[1] }],
      [A, { mapId: pool[2] }],
      [B, { side: "T" }],
      [B, { mapId: pool[3] }],
      [A, { side: "CT" }],
      [A, { mapId: pool[4] }],
      [B, { mapId: pool[5] }],
      [A, { mapId: pool[6] }],
      [B, { mapId: pool[7] }],
      [A, { mapId: pool[8] }],
    ];
    for (const [who, mv] of moves)
      expect((await play(db, lobbyId, who, mv)).ok).toBe(true);
    const maps = await db
      .select()
      .from(schema.matchMaps)
      .where(eq(schema.matchMaps.matchId, m.id))
      .orderBy(asc(schema.matchMaps.order));
    expect(maps.map((x) => [x.mapId, x.pickedBy, x.teamAStartSide])).toEqual([
      [pool[2], "A", "CT"],
      [pool[3], "B", "CT"],
      [pool[9], null, null],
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
    await play(
      db,
      lobbyId,
      { id: m.captainA! },
      { mapId: pool[0] },
    );
    expect((await drawMapsTx(db, lobbyId)).ok).toBe(false);
    await resetVetoTx(db, lobbyId);
    expect((await drawMapsTx(db, lobbyId)).ok).toBe(true);
  });
});

describe("timer do veto no banco", () => {
  const t0 = new Date("2026-12-11T20:00:00Z");
  const at = (s: number) => new Date(t0.getTime() + s * 1000);
  const first = 30 + FIRST_TURN_BONUS_SECONDS; // 1ª vez: 30 s + bônus
  const actions = async () =>
    db
      .select()
      .from(schema.vetoActions)
      .where(eq(schema.vetoActions.matchId, (await match()).id))
      .orderBy(asc(schema.vetoActions.step));

  beforeEach(async () => {
    await setup("bo1");
    // Veto liberado em t0 com o timer padrão (30 s).
    await db
      .update(schema.matches)
      .set({ vetoTurnStartedAt: t0 })
      .where(eq(schema.matches.lobbyId, lobbyId));
  }, 30_000);

  it("confirmar os times liga o timer padrão de 30 s", async () => {
    const m = await match();
    expect(m.vetoTurnSeconds).toBe(30);
    expect(m.vetoTurnStartedAt).not.toBeNull();
  });

  it("dentro do prazo nada acontece; vencido, o sistema bane pelo time da vez", async () => {
    expect(await refreshVetoTx(db, lobbyId, at(first - 1))).toEqual({
      auto: 0,
      done: false,
    });
    expect(await actions()).toHaveLength(0);
    const r = await refreshVetoTx(db, lobbyId, at(first + 1), () => 0);
    expect(r).toEqual({ auto: 1, done: false });
    const [a] = await actions();
    expect(a.team).toBe("A");
    expect(a.kind).toBe("ban");
    expect(a.actorId).toBeNull();
    // A próxima vez começa no fim da anterior (não na hora em que alguém abriu a página).
    expect((await match()).vetoTurnStartedAt?.getTime()).toBe(
      at(first).getTime(),
    );
  });

  it("ninguém joga: o veto inteiro se resolve sozinho e o lobby entra em jogo", async () => {
    const r = await refreshVetoTx(db, lobbyId, at(first + 9 * 30));
    expect(r.done).toBe(true);
    expect(r.auto).toBe(9);
    expect(await status()).toBe("live");
    const maps = await db
      .select()
      .from(schema.matchMaps)
      .where(eq(schema.matchMaps.matchId, (await match()).id));
    expect(maps).toHaveLength(1);
    expect((await match()).vetoTurnStartedAt).toBeNull();
  });

  it("vez vencida: a jogada atrasada do capitão não vale", async () => {
    const m = await match();
    const pool = await poolIds(db);
    const late = await play(
      db,
      lobbyId,
      { id: m.captainA! },
      { mapId: pool[0] },
      at(first + 5),
    );
    expect(late.ok).toBe(false);
    const list = await actions();
    expect(list).toHaveLength(1);
    expect(list[0].actorId).toBeNull();
  });

  it("jogada atrasada: o pedido de uma vez que passou não vale na vez seguinte do mesmo capitão", async () => {
    const m = await match();
    const [a, b, c, d] = await poolIds(db);
    const A = { id: m.captainA! };
    const B = { id: m.captainB! };
    // Fica preso no caminho desde a 1ª vez do capitão A.
    const stuck = { mapId: d, turn: turnId(m.vetoTurnStartedAt) };
    expect((await play(db, lobbyId, A, { mapId: a }, at(5))).ok).toBe(true);
    expect((await play(db, lobbyId, B, { mapId: b }, at(10))).ok).toBe(true);
    const late = await vetoMoveTx(db, lobbyId, A, stuck, at(12));
    expect(late).toEqual({ ok: false, error: expect.stringContaining("chegou atrasada") });
    expect((await actions()).map((x) => x.mapId)).toEqual([a, b]);
    // A vez continua dele, com o relógio intacto, e a jogada de verdade vale.
    expect((await match()).vetoTurnStartedAt).toEqual(at(10));
    expect((await play(db, lobbyId, A, { mapId: c }, at(15))).ok).toBe(true);
  });

  it("jogada atrasada: o pedido de antes de recomeçar o veto não vale depois", async () => {
    const m = await match();
    const [a, b] = await poolIds(db);
    const A = { id: m.captainA! };
    const stuck = { mapId: b, turn: turnId(m.vetoTurnStartedAt) };
    expect((await play(db, lobbyId, A, { mapId: a }, at(5))).ok).toBe(true);
    expect((await resetVetoTx(db, lobbyId, at(8))).ok).toBe(true);
    // De novo a 1ª jogada, do mesmo capitão, na mesma partida.
    expect((await vetoMoveTx(db, lobbyId, A, stuck, at(9))).ok).toBe(false);
    expect(await actions()).toHaveLength(0);
  });

  it("jogada no prazo reinicia o relógio para a vez seguinte", async () => {
    const m = await match();
    const pool = await poolIds(db);
    const ok = await play(
      db,
      lobbyId,
      { id: m.captainA! },
      { mapId: pool[0] },
      at(10),
    );
    expect(ok.ok).toBe(true);
    expect((await match()).vetoTurnStartedAt?.getTime()).toBe(
      at(10).getTime(),
    );
    // 2ª vez: 30 s a partir de t0+10 (sem bônus).
    expect((await refreshVetoTx(db, lobbyId, at(39))).auto).toBe(0);
    expect((await refreshVetoTx(db, lobbyId, at(41))).auto).toBe(1);
  });

  it("organizador desliga o timer: nada é jogado sozinho", async () => {
    expect((await setVetoTimerTx(db, lobbyId, 0, at(5))).ok).toBe(true);
    expect((await refreshVetoTx(db, lobbyId, at(3600))).auto).toBe(0);
    expect(await status()).toBe("veto");
  });

  it("organizador muda o tempo: a vez atual recomeça com o tempo novo", async () => {
    expect((await setVetoTimerTx(db, lobbyId, 60, at(20))).ok).toBe(true);
    expect((await setVetoTimerTx(db, lobbyId, 7, at(20))).ok).toBe(false);
    const m = await match();
    expect(m.vetoTurnSeconds).toBe(60);
    // Ainda é a 1ª vez: 60 s + bônus a partir de t0+20.
    const limit = 20 + 60 + FIRST_TURN_BONUS_SECONDS;
    expect((await refreshVetoTx(db, lobbyId, at(limit - 1))).auto).toBe(0);
    expect((await refreshVetoTx(db, lobbyId, at(limit + 1))).auto).toBe(1);
  });

  it("recomeçar o veto zera o relógio", async () => {
    await refreshVetoTx(db, lobbyId, at(first + 1));
    expect(await actions()).toHaveLength(1);
    await resetVetoTx(db, lobbyId, at(200));
    expect(await actions()).toHaveLength(0);
    expect((await refreshVetoTx(db, lobbyId, at(200 + first - 1))).auto).toBe(
      0,
    );
  });

  it("MD3: lado escolhido pelo sistema quando o tempo acaba", async () => {
    await setup("bo3");
    await db
      .update(schema.matches)
      .set({ vetoTurnStartedAt: t0 })
      .where(eq(schema.matches.lobbyId, lobbyId));
    const r = await refreshVetoTx(db, lobbyId, at(first + 11 * 30), () => 1);
    expect(r).toEqual({ auto: 11, done: true });
    const sides = (await actions()).filter((a) => a.kind === "side");
    expect(sides.map((s) => s.side)).toEqual(["T", "T"]);
  }, 30_000);
});
