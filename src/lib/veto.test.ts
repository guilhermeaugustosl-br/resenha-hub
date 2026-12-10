import { describe, expect, it } from "vitest";
import {
  applyMove,
  drawMaps,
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
