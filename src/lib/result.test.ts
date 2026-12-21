import { describe, expect, it } from "vitest";
import { displayRating } from "./balance";
import {
  mapsWon,
  performanceFactor,
  rateMatch,
  seriesWinner,
  validScore,
} from "./result";

const team = (prefix: string) =>
  Array.from({ length: 5 }, (_, i) => ({
    id: `${prefix}${i}`,
    mu: 25,
    sigma: 25 / 3,
  }));

describe("resultado", () => {
  it("valida placar", () => {
    expect(validScore(13, 7)).toBeNull();
    expect(validScore(16, 14)).toBeNull();
    expect(validScore(12, 12)).not.toBeNull();
    expect(validScore(-1, 13)).not.toBeNull();
    expect(validScore(1.5, 13)).not.toBeNull();
  });

  it("vencedor da série", () => {
    expect(
      seriesWinner("bo1", [{ order: 1, scoreA: null, scoreB: null }]),
    ).toBeNull();
    expect(seriesWinner("bo1", [{ order: 1, scoreA: 9, scoreB: 13 }])).toBe(
      "B",
    );
    const bo3 = [
      { order: 1, scoreA: 13, scoreB: 5 },
      { order: 2, scoreA: 13, scoreB: 11 },
      { order: 3, scoreA: null, scoreB: null },
    ];
    expect(seriesWinner("bo3", bo3)).toBe("A"); // 2 x 0, terceiro mapa dispensado
    expect(
      seriesWinner("bo3", [
        bo3[0],
        { order: 2, scoreA: 3, scoreB: 13 },
        bo3[2],
      ]),
    ).toBeNull();
    expect(
      seriesWinner("bo3", [
        bo3[0],
        { order: 2, scoreA: 3, scoreB: 13 },
        { order: 3, scoreA: 10, scoreB: 13 },
      ]),
    ).toBe("B");
    expect(
      mapsWon([
        bo3[0],
        { order: 2, scoreA: 3, scoreB: 13 },
        { order: 3, scoreA: 10, scoreB: 13 },
      ]),
    ).toEqual({ A: 1, B: 2 });
  });

  it("quem ganha sobe, quem perde desce, e a incerteza cai para todos", () => {
    const a = team("a");
    const b = team("b");
    const r = rateMatch(a, b, "A");
    for (const p of a) {
      expect(r.get(p.id)!.mu).toBeGreaterThan(25);
      expect(r.get(p.id)!.sigma).toBeLessThan(25 / 3);
      expect(
        displayRating(r.get(p.id)!.mu, r.get(p.id)!.sigma),
      ).toBeGreaterThan(0);
    }
    for (const p of b) expect(r.get(p.id)!.mu).toBeLessThan(25);
  });
});

describe("ajuste pelo Impacto (RH-BL-45)", () => {
  const p = (id: string) => ({ id, mu: 15, sigma: 6 });
  const A = ["a1", "a2", "a3", "a4", "a5"].map(p);
  const B = ["b1", "b2", "b3", "b4", "b5"].map(p);

  it("fator: 1 sem stats, ±2,5% a cada 0,10 de Impacto, limitado a ±15%", () => {
    expect(performanceFactor(null)).toBe(1);
    expect(performanceFactor(1)).toBe(1);
    expect(performanceFactor(1.2)).toBe(1.05);
    expect(performanceFactor(0.8)).toBe(0.95);
    expect(performanceFactor(2.5)).toBe(1.15);
    expect(performanceFactor(0)).toBe(0.85);
  });

  it("sem fatores é igual ao OpenSkill puro", () => {
    const plain = rateMatch(A, B, "A");
    const same = rateMatch(A, B, "A", new Map());
    expect(same).toEqual(plain);
  });

  it("vencedor com Impacto alto ganha mais; perdedor com Impacto alto perde menos", () => {
    const base = rateMatch(A, B, "A");
    const f = new Map([["a1", 1.15], ["a2", 0.85], ["b1", 1.15], ["b2", 0.85]]);
    const next = rateMatch(A, B, "A", f);
    const d = (m: Map<string, { mu: number }>, id: string) => m.get(id)!.mu - 15;
    expect(d(next, "a1")).toBeCloseTo(d(base, "a1") * 1.15);
    expect(d(next, "a2")).toBeCloseTo(d(base, "a2") * 0.85);
    expect(d(next, "b1")).toBeCloseTo(d(base, "b1") * 0.85); // perde menos
    expect(d(next, "b2")).toBeCloseTo(d(base, "b2") * 1.15); // perde mais
    // Vitória continua mandando: ninguém que venceu perde, ninguém que perdeu ganha.
    expect(d(next, "a2")).toBeGreaterThan(0);
    expect(d(next, "b1")).toBeLessThan(0);
    // σ não muda com o fator.
    expect(next.get("a1")!.sigma).toBe(base.get("a1")!.sigma);
  });
});
