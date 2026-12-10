import { describe, expect, it } from "vitest";
import { displayRating } from "./balance";
import { mapsWon, rateMatch, seriesWinner, validScore } from "./result";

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
