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
import { FIRST_TURN_BONUS_SECONDS } from "./veto";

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

  it("organizador que joga a partida não age pelo time adversário (RH-BL-8)", async () => {
    const pool = await poolIds(db);
    const m = await match();
    const [org] = await db
      .select({ team: schema.matchPlayers.team })
      .from(schema.matchPlayers)
      .where(eq(schema.matchPlayers.playerId, organizer));
    const mine = org.team;
    // Veto começa pelo time A (setup). Se o organizador é do B, a 1ª vez é do adversário.
    if (mine === "B") {
      const r = await vetoMoveTx(db, lobbyId, { id: organizer, canOverride: true }, { mapId: pool[0] });
      expect(r).toMatchObject({ ok: false });
      expect((r as { error: string }).error).toMatch(/outro time/);
      expect(
        (await vetoMoveTx(db, lobbyId, { id: m.captainA!, canOverride: false }, { mapId: pool[0] })).ok,
      ).toBe(true);
    }
    // Na vez do próprio time ele pode jogar pelo capitão.
    const r = await vetoMoveTx(db, lobbyId, { id: organizer, canOverride: true }, { mapId: pool[1] });
    expect(r.ok).toBe(true);
    // E logo depois a vez é do adversário: barrado.
    const r2 = await vetoMoveTx(db, lobbyId, { id: organizer, canOverride: true }, { mapId: pool[2] });
    expect(r2.ok).toBe(false);
  });

  it("organizador joga pelo capitão ausente e pode recomeçar o veto", async () => {
    const pool = await poolIds(db);
    // Admin de fora da partida pode jogar pelos dois times.
    const [outsider] = await db
      .insert(schema.players)
      .values({ nickname: "admin_fora" })
      .returning({ id: schema.players.id });
    expect(
      (
        await vetoMoveTx(
          db,
          lobbyId,
          { id: outsider.id, canOverride: true },
          { mapId: pool[0] },
        )
      ).ok,
    ).toBe(true);
    expect(
      (
        await vetoMoveTx(
          db,
          lobbyId,
          { id: outsider.id, canOverride: true },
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
    const r = await refreshVetoTx(db, lobbyId, at(first + 6 * 30));
    expect(r.done).toBe(true);
    expect(r.auto).toBe(6);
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
    const late = await vetoMoveTx(
      db,
      lobbyId,
      { id: m.captainA!, canOverride: false },
      { mapId: pool[0] },
      at(first + 5),
    );
    expect(late.ok).toBe(false);
    const list = await actions();
    expect(list).toHaveLength(1);
    expect(list[0].actorId).toBeNull();
  });

  it("jogada no prazo reinicia o relógio para a vez seguinte", async () => {
    const m = await match();
    const pool = await poolIds(db);
    const ok = await vetoMoveTx(
      db,
      lobbyId,
      { id: m.captainA!, canOverride: false },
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
    const r = await refreshVetoTx(db, lobbyId, at(first + 7 * 30), () => 1);
    expect(r).toEqual({ auto: 8, done: true });
    const sides = (await actions()).filter((a) => a.kind === "side");
    expect(sides.map((s) => s.side)).toEqual(["T", "T"]);
  }, 30_000);
});
