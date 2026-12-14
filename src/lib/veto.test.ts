import { describe, expect, it } from "vitest";
import {
  applyMove,
  drawMaps,
  FIRST_TURN_BONUS_SECONDS,
  randomMove,
  turnDeadline,
  validTurnSeconds,
  banCount,
  vetoPlan,
  vetoState,
  type Action,
  type Format,
  type Move,
  type Team,
} from "./veto";

const pool = [
  "mirage",
  "overpass",
  "dust2",
  "nuke",
  "inferno",
  "train",
  "ancient",
];

function play(format: Format, starts: Team, moves: Move[]) {
  const actions: Action[] = [];
  for (const m of moves) {
    const s = vetoState(format, starts, pool, actions);
    const r = applyMove(s, s.next!.team, m);
    if (!r.ok) throw new Error(r.error);
    actions.push(r.action);
  }
  return vetoState(format, starts, pool, actions);
}

describe("veto com pool de 10 mapas", () => {
  const big = [...pool, "cache", "vertigo", "cobblestone"];

  it("MD1: 9 bans alternados e sobra 1", () => {
    expect(vetoPlan("bo1", "A", 10).map((s) => s.team).join("")).toBe("ABABABABA");
    expect(banCount("bo1", 10)).toBe(9);
    const actions: Action[] = [];
    for (const mapId of big.slice(0, 9)) {
      const st = vetoState("bo1", "A", big, actions);
      const r = applyMove(st, st.next!.team, { mapId });
      if (!r.ok) throw new Error(r.error);
      actions.push(r.action);
    }
    const end = vetoState("bo1", "A", big, actions);
    expect(end.done).toBe(true);
    expect(end.maps.map((m) => m.mapId)).toEqual(["cobblestone"]);
  });

  it("MD3: 2 bans, 2 picks com lado e mais 5 bans até o decider", () => {
    expect(vetoPlan("bo3", "B", 10).map((s) => `${s.kind}${s.team}`)).toEqual([
      "banB", "banA", "pickB", "sideA", "pickA", "sideB", "banB", "banA", "banB", "banA", "banB",
    ]);
    expect(banCount("bo3", 10)).toBe(7);
  });

  it("pool de 7 continua com o plano antigo", () => {
    expect(vetoPlan("bo3", "A", 7)).toEqual(vetoPlan("bo3", "A"));
    expect(banCount("bo1", 7)).toBe(6);
  });
});

describe("veto", () => {
  it("MD1: 6 bans alternados começando pelo sorteado; sobra 1 mapa, lado na faca", () => {
    expect(
      vetoPlan("bo1", "B")
        .map((s) => s.team)
        .join(""),
    ).toBe("BABABA");
    const s = play(
      "bo1",
      "A",
      pool.slice(0, 6).map((mapId) => ({ mapId })),
    );
    expect(s.done).toBe(true);
    expect(s.maps).toEqual([
      { order: 1, mapId: "ancient", pickedBy: null, teamAStartSide: null },
    ]);
  });

  it("MD3: ban, ban, pick+lado, pick+lado, ban, ban e decider", () => {
    expect(vetoPlan("bo3", "A").map((s) => `${s.kind}${s.team}`)).toEqual([
      "banA",
      "banB",
      "pickA",
      "sideB",
      "pickB",
      "sideA",
      "banA",
      "banB",
    ]);
    const s = play("bo3", "A", [
      { mapId: "mirage" },
      { mapId: "overpass" },
      { mapId: "dust2" }, // A escolhe Dust2
      { side: "CT" }, // B começa CT na Dust2 → A começa TR
      { mapId: "nuke" }, // B escolhe Nuke
      { side: "CT" }, // A começa CT na Nuke
      { mapId: "inferno" },
      { mapId: "train" },
    ]);
    expect(s.done).toBe(true);
    expect(s.maps).toEqual([
      { order: 1, mapId: "dust2", pickedBy: "A", teamAStartSide: "T" },
      { order: 2, mapId: "nuke", pickedBy: "B", teamAStartSide: "CT" },
      { order: 3, mapId: "ancient", pickedBy: null, teamAStartSide: null },
    ]);
  });

  it("recusa jogada fora da vez, mapa repetido e lado inválido", () => {
    const s0 = vetoState("bo3", "A", pool, []);
    expect(applyMove(s0, "B", { mapId: "mirage" }).ok).toBe(false);
    const s1 = play("bo3", "A", [{ mapId: "mirage" }]);
    expect(applyMove(s1, "B", { mapId: "mirage" }).ok).toBe(false);
    expect(applyMove(s1, "B", { mapId: "zzz" }).ok).toBe(false);
    const s3 = play("bo3", "A", [
      { mapId: "mirage" },
      { mapId: "nuke" },
      { mapId: "dust2" },
    ]);
    expect(s3.next?.kind).toBe("side");
    expect(s3.sideFor).toBe("dust2");
    expect(applyMove(s3, "B", { mapId: "train" }).ok).toBe(false);
    const done = play(
      "bo1",
      "A",
      pool.slice(0, 6).map((mapId) => ({ mapId })),
    );
    expect(applyMove(done, "A", { mapId: "ancient" }).ok).toBe(false);
  });

  it("sorteio: MD1 dá 1 mapa, MD3 dá 3 mapas distintos do pool, lado na faca", () => {
    const one = drawMaps(pool, "bo1", () => 0);
    expect(one).toHaveLength(1);
    const three = drawMaps(pool, "bo3", (max) =>
      Math.floor(Math.random() * max),
    );
    expect(three.map((m) => m.order)).toEqual([1, 2, 3]);
    expect(new Set(three.map((m) => m.mapId)).size).toBe(3);
    for (const m of three) {
      expect(pool).toContain(m.mapId);
      expect(m.pickedBy).toBeNull();
      expect(m.teamAStartSide).toBeNull();
    }
  });

  it("sorteio é uniforme o bastante (todo mapa sai em 1000 sorteios)", () => {
    const seen = new Map<string, number>();
    for (let i = 0; i < 1000; i++) {
      const [m] = drawMaps(pool, "bo1", (max) =>
        Math.floor(Math.random() * max),
      );
      seen.set(m.mapId, (seen.get(m.mapId) ?? 0) + 1);
    }
    expect(seen.size).toBe(7);
    for (const n of seen.values()) expect(n).toBeGreaterThan(80);
  });
});

describe("timer do veto", () => {
  const t0 = new Date("2026-12-11T20:00:00Z");

  it("sem timer: desligado (0) ou sem início não tem prazo", () => {
    expect(turnDeadline(t0, 0, 1)).toBeNull();
    expect(turnDeadline(null, 30, 1)).toBeNull();
  });

  it("1ª jogada ganha bônus; as outras têm só o tempo da vez", () => {
    expect(turnDeadline(t0, 30, 0)!.getTime() - t0.getTime()).toBe(
      (30 + FIRST_TURN_BONUS_SECONDS) * 1000,
    );
    expect(turnDeadline(t0, 30, 3)!.getTime() - t0.getTime()).toBe(30_000);
  });

  it("só aceita os tempos oferecidos ao organizador", () => {
    expect(validTurnSeconds(0)).toBe(true);
    expect(validTurnSeconds(30)).toBe(true);
    expect(validTurnSeconds(7)).toBe(false);
    expect(validTurnSeconds(-30)).toBe(false);
  });

  it("jogada aleatória é sempre válida para o time da vez", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g"];
    const actions: Action[] = [];
    // Joga o MD3 inteiro só com jogadas aleatórias (sorteio sempre no último índice).
    for (;;) {
      const s = vetoState("bo3", "B", ids, actions);
      if (!s.next) break;
      const move = randomMove(s, (max) => max - 1);
      const r = applyMove(s, s.next.team, move);
      expect(r.ok).toBe(true);
      if (r.ok) actions.push(r.action);
    }
    const done = vetoState("bo3", "B", ids, actions);
    expect(done.done).toBe(true);
    expect(done.maps).toHaveLength(3);
    expect(done.maps[0].teamAStartSide).not.toBeNull();
  });

  it("lado aleatório: 0 = CT, 1 = TR", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g"];
    const actions: Action[] = [
      { step: 0, team: "A", kind: "ban", mapId: "a", side: null },
      { step: 1, team: "B", kind: "ban", mapId: "b", side: null },
      { step: 2, team: "A", kind: "pick", mapId: "c", side: null },
    ];
    const s = vetoState("bo3", "A", ids, actions);
    expect(s.next?.kind).toBe("side");
    expect(randomMove(s, () => 0)).toEqual({ side: "CT" });
    expect(randomMove(s, () => 1)).toEqual({ side: "T" });
  });
});
