import { describe, expect, it } from "vitest";
import { dayRange, filtersQuery, impactRating, matchHighlights, matchMvp, parseFilters, scoreboard, signed } from "./history";

describe("filtros do histórico", () => {
  it("aceita valores válidos e ignora lixo", () => {
    expect(
      parseFilters({
        mapa: "de_mirage",
        jogador: "0b1e7c1a-1111-4222-8333-444455556666",
        de: "2026-12-01",
        ate: "2026-12-31",
        pagina: "2",
      }),
    ).toEqual({
      map: "de_mirage",
      player: "0b1e7c1a-1111-4222-8333-444455556666",
      from: "2026-12-01",
      to: "2026-12-31",
      kind: undefined,
      page: 2,
    });
    expect(
      parseFilters({ mapa: "'; drop", jogador: "x", de: "2026-02-30", pagina: "-3" }),
    ).toEqual({ map: undefined, player: undefined, from: undefined, to: undefined, kind: undefined, page: 1 });
  });

  it("tipo: só treino ou só valendo", () => {
    expect(parseFilters({ tipo: "treino" }).kind).toBe("treino");
    expect(parseFilters({ tipo: "valendo" }).kind).toBe("valendo");
    expect(parseFilters({ tipo: "x" }).kind).toBeUndefined();
    expect(filtersQuery(parseFilters({ tipo: "treino", pagina: "2" }))).toBe("?tipo=treino&pagina=2");
  });

  it("dia inteiro em Brasília", () => {
    const r = dayRange({ from: "2026-12-10", to: "2026-12-10" });
    expect(r.from?.toISOString()).toBe("2026-12-10T03:00:00.000Z");
    expect(r.until?.toISOString()).toBe("2026-12-11T03:00:00.000Z");
  });

  it("query string mantém filtros", () => {
    const f = parseFilters({ mapa: "de_nuke" });
    expect(filtersQuery(f)).toBe("?mapa=de_nuke");
    expect(filtersQuery(f, { page: 3 })).toBe("?mapa=de_nuke&pagina=3");
    expect(filtersQuery(parseFilters({}))).toBe("");
  });
});

describe("scoreboard", () => {
  const players = [
    { playerId: "a", nickname: "Ana", team: "A" as const, muBefore: 25, sigmaBefore: 8, muAfter: 27, sigmaAfter: 7.5 },
    { playerId: "b", nickname: "Bia", team: "B" as const, muBefore: 25, sigmaBefore: 8, muAfter: null, sigmaAfter: null },
  ];
  const stat = (playerId: string, mapOrder: number, kills: number) => ({
    playerId, mapOrder, kills, deaths: 5, assists: 1, damage: 1000, headshotKills: 2, roundsPlayed: 10, mvps: 1,
  });

  it("soma mapas na série e separa por mapa", () => {
    const stats = [stat("a", 1, 10), stat("a", 2, 6)];
    const all = scoreboard(players, stats, null);
    expect(all[0]).toMatchObject({ nickname: "Ana", kills: 16, deaths: 10, diff: 6, adr: 100, hsPct: 25, mvps: 2 });
    expect(all[0].ratingDelta).toBeCloseTo(27 - 22.5 - (25 - 24), 5);
    expect(all[1]).toMatchObject({ nickname: "Bia", kills: null, ratingDelta: null });
    expect(scoreboard(players, stats, 2)[0].kills).toBe(6);
  });

  it("sinal com vírgula", () => {
    expect(signed(1.234)).toBe("+1,23");
    expect(signed(-0.5)).toBe("−0,50");
    expect(signed(0)).toBe("0,00");
  });
});

describe("impacto, MVP e destaques", () => {
  it("impacto 1,00 com números médios do HLTV 1.0", () => {
    // 20 rounds: KPR 0,679 e SPR 0,317 não fecham redondos; confere a ordem de grandeza.
    const r = impactRating({ kills: 14, deaths: 14, rounds: 20, k1: 8, k2: 3, k3: 0, k4: 0, k5: 0 });
    expect(r).toBeGreaterThan(0.85);
    expect(r).toBeLessThan(1.15);
    expect(impactRating({ kills: 0, deaths: 0, rounds: 0, k1: 0, k2: 0, k3: 0, k4: 0, k5: 0 })).toBeNull();
  });

  it("sem rounds de 1 kill, estima pelos kills", () => {
    const a = impactRating({ kills: 10, deaths: 10, rounds: 20, k1: 0, k2: 2, k3: 0, k4: 0, k5: 0 });
    const b = impactRating({ kills: 10, deaths: 10, rounds: 20, k1: 6, k2: 2, k3: 0, k4: 0, k5: 0 });
    expect(a).toBe(b);
  });

  const players = [
    { playerId: "a", nickname: "Ana", team: "A" as const, muBefore: 25, sigmaBefore: 8, muAfter: 27, sigmaAfter: 7.5 },
    { playerId: "b", nickname: "Bia", team: "B" as const, muBefore: 25, sigmaBefore: 8, muAfter: 23, sigmaAfter: 7.5 },
  ];
  const row = (playerId: string, kills: number, extra: object = {}) => ({
    playerId, mapOrder: 1, kills, deaths: 15, assists: 3, damage: kills * 120, headshotKills: 5,
    roundsPlayed: 24, mvps: 2, ...extra,
  });

  it("MVP é quem tem o maior impacto", () => {
    const lines = scoreboard(players, [row("a", 25, { k2: 4, kastRounds: 18 }), row("b", 12)], null);
    expect(matchMvp(lines)?.nickname).toBe("Ana");
    expect(lines.find((l) => l.playerId === "a")?.kastPct).toBe(75);
    expect(matchMvp(scoreboard(players, [], null))).toBeNull();
  });

  it("destaques pulam categoria zerada", () => {
    const lines = scoreboard(players, [row("a", 20), row("b", 22, { firstKills: 4 })], null);
    const h = matchHighlights(lines);
    expect(h.find((x) => x.key === "kills")?.line.nickname).toBe("Bia");
    expect(h.find((x) => x.key === "fk")?.value).toBe("4");
    expect(h.some((x) => x.key === "clutch")).toBe(false);
    expect(h.some((x) => x.key === "kast")).toBe(false);
  });
});
