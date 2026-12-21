import { describe, expect, it } from "vitest";
import { currentStreak, kdRatio, pickHighlights, sumStats, type LeaderInput } from "./stats";

const row = (k: number, d: number, dmg: number, hs: number, rounds: number, mvps = 0) => ({
  kills: k,
  deaths: d,
  assists: 1,
  damage: dmg,
  headshotKills: hs,
  roundsPlayed: rounds,
  mvps,
});

describe("stats", () => {
  it("soma mapas e calcula K/D, ADR e HS%", () => {
    const t = sumStats([row(20, 10, 2000, 10, 20, 3), row(10, 10, 1000, 5, 10, 1)]);
    expect(t).toMatchObject({ kills: 30, deaths: 20, assists: 2, rounds: 30, mvps: 4, kd: 1.5, adr: 100, hsPct: 50 });
  });

  it("sem dados vira null, sem dividir por zero", () => {
    expect(sumStats([])).toMatchObject({ kd: null, adr: null, hsPct: null });
    expect(kdRatio(5, 0)).toBe(5);
    expect(kdRatio(0, 4)).toBe(0);
  });

  it("sequência de vitórias e derrotas", () => {
    expect(currentStreak([])).toBe(0);
    expect(currentStreak([true, true, false, true])).toBe(2);
    expect(currentStreak([false, false, false])).toBe(-3);
  });

  it("destaques: médias exigem partidas mínimas", () => {
    const p = (id: string, statMatches: number, wins: number, rows: ReturnType<typeof row>[]): LeaderInput => ({
      id,
      nickname: id,
      statMatches,
      wins,
      totals: sumStats(rows),
      matchMvps: rows[0].mvps,
    });
    const sortudo = p("sortudo", 1, 1, [row(30, 2, 4000, 25, 20, 9)]);
    const regular = p("regular", 5, 4, [row(80, 60, 9000, 40, 100, 6)]);
    const h = pickHighlights([sortudo, regular], 3);
    const by = Object.fromEntries(h.map((x) => [x.key, x]));
    expect(by.kd.nickname).toBe("regular");
    expect(by.kd.value).toBe("1,33");
    expect(by.adr.value).toBe("90,0");
    expect(by.mvps.nickname).toBe("sortudo"); // contagem não exige mínimo
    expect(by.wins.nickname).toBe("regular");
    expect(pickHighlights([sortudo], 3).map((x) => x.key)).toEqual(["mvps", "kills", "wins"]);
  });
});
