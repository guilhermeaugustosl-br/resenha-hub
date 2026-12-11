import { describe, expect, it } from "vitest";
import { computeAchievements, type PlayerMatch } from "./achievements";

let n = 0;
const match = (won: boolean, extra: Partial<PlayerMatch> = {}): PlayerMatch => ({
  matchId: `m${n}`,
  finishedAt: new Date(Date.UTC(2026, 11, 1, 0, n++)),
  team: "A",
  winner: won ? "A" : "B",
  predictedWinA: 0.5,
  wasCaptain: false,
  maps: [{ own: won ? 13 : 8, opp: won ? 8 : 13 }],
  stats: null,
  topFragger: false,
  ...extra,
});
const byCode = (list: ReturnType<typeof computeAchievements>) =>
  Object.fromEntries(list.map((a) => [a.code, a]));

describe("conquistas", () => {
  it("sem partidas, nada conquistado", () => {
    const a = computeAchievements([]);
    expect(a.every((x) => x.earnedAt === null && x.count === 0)).toBe(true);
    expect(byCode(a)["em-chamas"].progress).toEqual([0, 3]);
  });

  it("estreia, primeira vitória e sequências", () => {
    const h = [match(false), match(true), match(true), match(true), match(false), match(true)];
    const a = byCode(computeAchievements(h));
    expect(a.estreia.earnedAt).toEqual(h[0].finishedAt);
    expect(a["primeira-vitoria"].earnedAt).toEqual(h[1].finishedAt);
    expect(a["primeira-vitoria"].count).toBe(1);
    expect(a["em-chamas"].earnedAt).toEqual(h[3].finishedAt);
    expect(a.imparavel.earnedAt).toBeNull();
    expect(a.imparavel.progress).toEqual([3, 5]);
  });

  it("zebra pelo lado certo, capitão, atropelo, ace e MVP", () => {
    const h = [
      match(true, { team: "B", winner: "B", predictedWinA: 0.7, wasCaptain: true }),
      match(true, { maps: [{ own: 13, opp: 2 }, { own: 13, opp: 3 }] }),
      match(false, { stats: { kills: 30, aces: 2, mvps: 5 }, topFragger: true }),
      match(true, { team: "A", predictedWinA: 0.7 }), // favorito: não é zebra
    ];
    const a = byCode(computeAchievements(h));
    expect(a.zebra.count).toBe(1);
    expect(a.capitao.count).toBe(1);
    expect(a.atropelo.count).toBe(2);
    expect(a.ace.count).toBe(2);
    expect(a.mvp.count).toBe(1);
  });

  it("pódio e campeão de temporada", () => {
    const a = byCode(
      computeAchievements([], [
        { seasonName: "T1", endedAt: new Date("2026-12-31"), position: 1 },
        { seasonName: "T2", endedAt: new Date("2027-01-31"), position: 3 },
      ]),
    );
    expect(a.campeao.count).toBe(1);
    expect(a.podio.count).toBe(2);
  });

  it("figurinha carimbada na 10ª partida", () => {
    const h = Array.from({ length: 10 }, () => match(false));
    const a = byCode(computeAchievements(h));
    expect(a.frequente.earnedAt).toEqual(h[9].finishedAt);
    expect(a.veterano.progress).toEqual([10, 50]);
  });
});
