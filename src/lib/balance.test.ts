import { describe, expect, it } from "vitest";
import {
  allSplits,
  balanceTeams,
  displayRating,
  rpDiff,
  strongest,
  toRp,
  winChance,
  type Skill,
} from "./balance";

const p = (id: string, mu: number, sigma = 2): Skill => ({ id, mu, sigma });
const ten = [
  p("a", 40),
  p("b", 38),
  p("c", 30),
  p("d", 29),
  p("e", 25),
  p("f", 24),
  p("g", 20),
  p("h", 19),
  p("i", 15),
  p("j", 14),
];

describe("balanceamento", () => {
  it("10 jogadores geram 126 divisões distintas, cada uma 5x5", () => {
    const splits = allSplits(ten);
    expect(splits).toHaveLength(126);
    const keys = new Set(splits.map((s) => [...s.teamA].sort().join()));
    expect(keys.size).toBe(126);
    for (const s of splits) {
      expect(s.teamA).toHaveLength(5);
      expect(s.teamB).toHaveLength(5);
      expect(new Set([...s.teamA, ...s.teamB]).size).toBe(10);
    }
  });

  it("times iguais dão 50%", () => {
    const same = [p("x", 25), p("y", 25)];
    expect(winChance([same[0]], [same[1]])).toBeCloseTo(0.5, 5);
  });

  it("escolhe uma divisão a até 1 ponto da mais equilibrada", () => {
    const best = Math.min(...allSplits(ten).map((x) => Math.abs(x.winA - 0.5)));
    for (const r of [0, 0.3, 0.7, 0.99]) {
      const s = balanceTeams(ten, { random: () => r });
      expect(Math.abs(s.winA - 0.5)).toBeLessThanOrEqual(best + 0.01 + 1e-9);
    }
  });

  it("com tolerância zero e um craque, ele fica no time mais fraco no resto", () => {
    const pros = [
      p("pro", 60),
      ...Array.from({ length: 9 }, (_, i) => p(`n${i}`, 20 + i)),
    ];
    const s = balanceTeams(pros, { tolerance: 0, random: () => 0 });
    const team = s.teamA.includes("pro") ? s.teamA : s.teamB;
    expect(team).toContain("pro");
    expect(team).not.toContain("n8");
  });

  it("winA é coerente com o lado sorteado", () => {
    const s = balanceTeams(ten, { random: () => 0.99 });
    const byId = new Map(ten.map((x) => [x.id, x]));
    const w = winChance(
      s.teamA.map((id) => byId.get(id)!),
      s.teamB.map((id) => byId.get(id)!),
    );
    expect(s.winA).toBeCloseTo(w, 10);
  });

  it("número ímpar de jogadores é recusado", () => {
    expect(() => allSplits(ten.slice(0, 9))).toThrow();
  });

  it("capitão sugerido é o de maior nota", () => {
    const m = new Map(ten.map((x) => [x.id, x]));
    expect(strongest(["e", "b", "j"], m)).toBe("b");
    expect(displayRating(25, 25 / 3)).toBe(0);
  });
});

describe("capitães separados", () => {
  it("apart nunca põe os dois no mesmo time", () => {
    const ps = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, mu: 20 + i, sigma: 3 }));
    for (let k = 0; k < 20; k++) {
      const s = balanceTeams(ps, { apart: ["p9", "p8"], random: () => (k * 0.37) % 1 });
      expect(s.teamA.includes("p9")).not.toBe(s.teamA.includes("p8"));
      expect(s.teamA).toHaveLength(5);
    }
  });
});

describe("RP (Resenha Points)", () => {
  it("1000 + 50 × rating, inteiro e sem negativo na faixa normal", () => {
    expect(toRp(0)).toBe(1000);
    expect(toRp(-3.96)).toBe(802);
    expect(toRp(1.2)).toBe(1060);
    expect(rpDiff(1.14)).toBe(57);
    expect(rpDiff(-0.9)).toBe(-45);
  });
});
