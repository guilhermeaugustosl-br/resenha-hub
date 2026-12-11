import { describe, expect, it } from "vitest";
import { seasonTable, suggestSeasonName, type SeasonMatch } from "./seasons";

const roster = (a: string[], b: string[]) => [
  ...a.map((playerId) => ({ playerId, team: "A" as const })),
  ...b.map((playerId) => ({ playerId, team: "B" as const })),
];

describe("classificação da temporada", () => {
  it("recomeça do zero e ordena por nota; só classifica quem tem o mínimo", () => {
    const m: SeasonMatch[] = [];
    for (let i = 0; i < 5; i++)
      m.push({ id: `m${i}`, winner: "A", roster: roster(["a1", "a2"], ["b1", "b2"]) });
    // c1 só jogou 1 partida (ganhou): não classifica com mínimo 5.
    m.push({ id: "x", winner: "A", roster: roster(["c1"], ["b1"]) });
    const t = seasonTable(m, 5);
    const pos = Object.fromEntries(t.map((r) => [r.playerId, r.position]));
    expect(pos.a1 === 1 || pos.a2 === 1).toBe(true);
    expect(pos.c1).toBeNull();
    expect(t.at(-1)!.playerId).toBe("c1");
    const a1 = t.find((r) => r.playerId === "a1")!;
    expect(a1).toMatchObject({ played: 5, wins: 5 });
    const b1 = t.find((r) => r.playerId === "b1")!;
    expect(b1).toMatchObject({ played: 6, wins: 0 });
    expect(a1.rating).toBeGreaterThan(b1.rating);
  });

  it("sem partidas, tabela vazia", () => {
    expect(seasonTable([])).toEqual([]);
  });

  it("sugere nome com número e mês", () => {
    expect(suggestSeasonName(0, new Date("2026-12-11T12:00:00Z"))).toBe(
      "Temporada 1 · Dezembro 2026",
    );
  });
});
