import { describe, expect, it } from "vitest";
import { rpAsRating, rpDelta } from "./rp-fixo";
import { toRp } from "./balance";

describe("RP fixo por partida", () => {
  it("sem Rating vale o fixo: vitória +30, derrota −25", () => {
    expect(rpDelta(true, null)).toBe(30);
    expect(rpDelta(false, null)).toBe(-25);
  });
  it("Rating 1,00 também vale o fixo", () => {
    expect(rpDelta(true, 1)).toBe(30);
    expect(rpDelta(false, 1)).toBe(-25);
  });
  it("melhor desempenho: +50 na vitória, −15 na derrota (1,50 ou mais)", () => {
    expect(rpDelta(true, 1.5)).toBe(50);
    expect(rpDelta(true, 2.4)).toBe(50);
    expect(rpDelta(false, 1.5)).toBe(-15);
    expect(rpDelta(false, 2)).toBe(-15);
  });
  it("pior desempenho: +10 na vitória, −35 na derrota (0,50 ou menos)", () => {
    expect(rpDelta(true, 0.5)).toBe(10);
    expect(rpDelta(true, 0.2)).toBe(10);
    expect(rpDelta(false, 0.5)).toBe(-35);
    expect(rpDelta(false, 0)).toBe(-35);
  });
  it("entre os extremos é proporcional", () => {
    expect(rpDelta(true, 1.25)).toBe(40);
    expect(rpDelta(false, 0.75)).toBe(-30);
  });
  it("rpAsRating volta ao mesmo RP pelo toRp das telas", () => {
    for (const rp of [1000, 1142, 940, 1031]) expect(toRp(rpAsRating(rp))).toBe(rp);
  });
});
