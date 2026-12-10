import { describe, expect, it } from "vitest";
import {
  applyMove,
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
});
