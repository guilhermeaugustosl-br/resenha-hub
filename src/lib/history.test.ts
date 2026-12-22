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

describe("fim normal do mapa e situação dos dados (PR A)", () => {
  it("A14 placares de fim normal e antecipado", async () => {
    const { normalMapEnd } = await import("./history");
    const normal: [number, number][] = [
      [13, 11], [13, 0], [7, 13],
      // 1ª prorrogação (começa em 12 x 12)
      [16, 12], [16, 13], [16, 14], [14, 16],
      // prorrogações seguintes (15 x 15, 18 x 18 ...)
      [19, 15], [19, 16], [19, 17], [17, 19], [22, 18], [22, 20], [25, 23],
    ];
    const early: [number, number][] = [
      [12, 8], [8, 3], [0, 1], [13, 12], [12, 12],
      // empate ou placar no meio de uma prorrogação: não é fim
      [15, 15], [18, 18], [15, 13], [17, 15], [14, 12],
      // impossíveis no MR3: o perdedor não pode estar abaixo do início da prorrogação
      [16, 11], [19, 14], [22, 17],
      // nem acima do que a prorrogação permite
      [16, 15], [19, 18],
    ];
    for (const [a, b] of normal) expect(normalMapEnd(a, b), `${a}x${b}`).toBe(true);
    for (const [a, b] of early) expect(normalMapEnd(a, b), `${a}x${b}`).toBe(false);
  });

  it("matchDataQuality: completa, incompleta, antecipada e sem stats", async () => {
    const { matchDataQuality } = await import("./history");
    const map = (o: Partial<Parameters<typeof matchDataQuality>[0][number]> = {}) => ({
      order: 1, scoreA: 13, scoreB: 9, maxRounds: 22, finalApplied: true, ...o,
    });
    expect(matchDataQuality([map()])).toEqual({ hasStats: true, complete: true, early: false });
    // Rounds gravados: igual ao placar completa; menos ou mais, não.
    expect(matchDataQuality([map({ maxRounds: 22 })]).complete).toBe(true);
    expect(matchDataQuality([map({ maxRounds: 21 })]).complete).toBe(false);
    expect(matchDataQuality([map({ maxRounds: 23 })]).complete).toBe(false);
    // Prorrogação completa (16 x 14 = 30 rounds) não é antecipada.
    expect(matchDataQuality([map({ scoreA: 16, scoreB: 14, maxRounds: 30 })])).toEqual({
      hasStats: true,
      complete: true,
      early: false,
    });
    expect(matchDataQuality([map({ scoreA: 19, scoreB: 17, maxRounds: 36 })]).early).toBe(false);
    expect(matchDataQuality([map({ finalApplied: false })]).complete).toBe(false);
    expect(matchDataQuality([map({ scoreA: 8, scoreB: 3, maxRounds: 11 })]).early).toBe(true);
    expect(matchDataQuality([map({ serverWinner: "B" })]).early).toBe(true); // W.O. contra o placar
    expect(matchDataQuality([map({ serverWinner: "A" })]).early).toBe(false);
    expect(matchDataQuality([map({ maxRounds: null })])).toMatchObject({ hasStats: false, complete: false });
    // MD3: um mapa sem o último round deixa a partida incompleta.
    expect(matchDataQuality([map(), map({ order: 2, maxRounds: 10 })]).complete).toBe(false);
  });
});

describe("playerRating (Rating com dano, assistências e MVPs)", () => {
  const base = { kills: 16, deaths: 15, rounds: 22, k1: 10, k2: 3, k3: 0, k4: 0, k5: 0 };
  it("jogador na média da galera fica perto de 1,00", async () => {
    const { playerRating } = await import("./history");
    const r = playerRating({ ...base, damage: 22 * 80, assists: 5, mvps: 2 })!;
    expect(r).toBeGreaterThan(0.9);
    expect(r).toBeLessThan(1.1);
  });
  it("assistências, dano e MVPs sobem o Rating com os mesmos abates", async () => {
    const { playerRating } = await import("./history");
    const pouco = playerRating({ ...base, damage: 22 * 60, assists: 1, mvps: 0 })!;
    const suporte = playerRating({ ...base, damage: 22 * 60, assists: 10, mvps: 0 })!;
    const dano = playerRating({ ...base, damage: 22 * 100, assists: 1, mvps: 0 })!;
    const mvp = playerRating({ ...base, damage: 22 * 60, assists: 1, mvps: 4 })!;
    expect(suporte).toBeGreaterThan(pouco);
    expect(dano).toBeGreaterThan(pouco);
    expect(mvp).toBeGreaterThan(pouco);
  });
  it("sem rounds não tem Rating", async () => {
    const { playerRating } = await import("./history");
    expect(playerRating({ ...base, rounds: 0, damage: 0, assists: 0, mvps: 0 })).toBeNull();
  });
});

describe("participação mínima e MVP estimado (PR B)", () => {
  const pl = (id: string, team: "A" | "B" = "A") => ({
    playerId: id, nickname: id, team, muBefore: 25, sigmaBefore: 8, muAfter: 26, sigmaAfter: 7.9, perfFactor: 1,
  });
  const st = (id: string, mapOrder: number, rounds: number, o: Partial<Record<string, number>> = {}) => ({
    playerId: id, mapOrder, kills: Math.round(rounds * 0.8), deaths: Math.round(rounds * 0.7), assists: 2,
    damage: rounds * 80, headshotKills: 3, roundsPlayed: rounds, mvps: 0, k2: 1, ...o,
  });
  const md3 = [
    { order: 1, scoreA: 13, scoreB: 11 },
    { order: 2, scoreA: 7, scoreB: 13 },
    { order: 3, scoreA: 13, scoreB: 9 },
  ];

  it("B1/B2 MD3 de 66 rounds: 24 de 66 (36%) não conta; 44 de 66 (67%) conta", async () => {
    const { scoreboard, seriesRounds } = await import("./history");
    const stats = [st("x", 1, 24), st("y", 1, 24), st("y", 2, 20)];
    expect(seriesRounds(md3, stats)).toBe(66);
    const lines = scoreboard([pl("x"), pl("y")], stats, null, md3);
    expect(lines.find((l) => l.playerId === "x")!.fewRounds).toBe(true);
    expect(lines.find((l) => l.playerId === "y")!.fewRounds).toBe(false);
    // Na aba do mapa 1, a conta usa só aquele mapa: os dois jogaram tudo.
    expect(scoreboard([pl("x"), pl("y")], stats, 1, md3).every((l) => !l.fewRounds)).toBe(true);
  });

  it("B3 exatamente 50% conta", async () => {
    const { enoughRounds } = await import("./history");
    expect(enoughRounds(10, 20)).toBe(true);
    expect(enoughRounds(9, 20)).toBe(false);
    expect(enoughRounds(0, 0)).toBe(true); // sem rounds da série: não marca ninguém
  });

  it("B4 abandonou no round 4 com 3 kills: Rating aparece, mas fora do MVP", async () => {
    const { scoreboard, matchMvp } = await import("./history");
    const maps = [{ order: 1, scoreA: 13, scoreB: 7 }];
    const stats = [
      st("saiu", 1, 4, { kills: 3, deaths: 0, k2: 0 }),
      st("ficou", 1, 20, { kills: 15, deaths: 14 }),
    ];
    const lines = scoreboard([pl("saiu"), pl("ficou")], stats, null, maps);
    const saiu = lines.find((l) => l.playerId === "saiu")!;
    expect(saiu.fewRounds).toBe(true);
    const ficou = lines.find((l) => l.playerId === "ficou")!;
    expect(saiu.impact).toBeGreaterThan(ficou.impact!); // aparece maior...
    expect(matchMvp(lines)!.playerId).toBe("ficou"); // ...mas não é o MVP
  });

  it("B5 caiu e voltou (17 de 20): conta, com o Rating dos 17", async () => {
    const { scoreboard, playerRating } = await import("./history");
    const maps = [{ order: 1, scoreA: 13, scoreB: 7 }];
    const s = st("v", 1, 17, { kills: 14, deaths: 10, k2: 2 });
    const [l] = scoreboard([pl("v")], [s], null, maps);
    expect(l.fewRounds).toBe(false);
    expect(l.impact).toBe(
      playerRating({ kills: 14, deaths: 10, rounds: 17, k1: 0, k2: 2, k3: 0, k4: 0, k5: 0, damage: 17 * 80, assists: 2, mvps: 0 }),
    );
  });

  it("B6/B7 titular substituído fica com poucos rounds; quem nunca entrou fica sem stats", async () => {
    const { scoreboard } = await import("./history");
    const maps = [{ order: 1, scoreA: 13, scoreB: 7 }];
    const lines = scoreboard([pl("titular"), pl("ausente"), pl("resto")], [st("titular", 1, 6), st("resto", 1, 20)], null, maps);
    expect(lines.find((l) => l.playerId === "titular")!.fewRounds).toBe(true);
    const aus = lines.find((l) => l.playerId === "ausente")!;
    expect([aus.impact, aus.fewRounds]).toEqual([null, false]);
  });

  it("B8 mapa sem placar salvo usa o maior rounds_played do mapa", async () => {
    const { seriesRounds } = await import("./history");
    const maps = [{ order: 1, scoreA: 13, scoreB: 7 }, { order: 2, scoreA: null, scoreB: null }];
    expect(seriesRounds(maps, [st("a", 1, 20), st("a", 2, 18), st("b", 2, 22)])).toBe(42);
  });

  it("B10/B13/B14 situação: sem multi-kills (ace sozinho não conta), um 2k basta", async () => {
    const { matchSituation, officialMatch, estimatedReason } = await import("./history");
    const maps = [{ order: 1, scoreA: 13, scoreB: 7 }];
    const old = [st("a", 1, 20, { k2: 0, aces: 1 }), st("b", 1, 20, { k2: 0 })];
    expect(matchSituation(maps, old)).toBe("sem-multikills");
    expect(officialMatch("sem-multikills", [pl("a")])).toBe(false);
    expect(estimatedReason("sem-multikills", false)).toBe(
      "O servidor não mandou os multi-kills desta partida: o Rating usa multi-kills estimados pelos abates por round, e o MVP é estimado.",
    );
    const one2k = [st("a", 1, 20, { k2: 1 }), st("b", 1, 20, { k2: 0 })];
    expect(matchSituation(maps, one2k)).toBe("completa");
  });

  it("multi-kills estimados (Poisson) só na tela, quando a partida chegou sem nenhum", async () => {
    const { estimateMultikills, playerRating, scoreboard } = await import("./history");
    expect(estimateMultikills(0, 20)).toEqual({ k2: 0, k3: 0, k4: 0 });
    const e = estimateMultikills(28, 20); // 1,4 kill por round
    expect(e.k2).toBeCloseTo(20 * Math.exp(-1.4) * 1.4 ** 2 / 2, 6);
    expect(e.k2).toBeGreaterThan(e.k3);
    expect(e.k3).toBeGreaterThan(e.k4);
    const maps = [{ order: 1, scoreA: 13, scoreB: 7 }];
    const old = [st("a", 1, 20, { k2: 0, kills: 28, deaths: 8 }), st("b", 1, 20, { k2: 0, kills: 10, deaths: 15 })];
    const [la] = scoreboard([pl("a"), pl("b")], old, null, maps).filter((l) => l.playerId === "a");
    const semEstimativa = playerRating({
      kills: 28, deaths: 8, rounds: 20, k1: 0, k2: 0, k3: 0, k4: 0, k5: 0, damage: 1600, assists: 2, mvps: 0,
    })!;
    expect(la.impact!).toBeGreaterThan(semEstimativa); // multi-kills contam
    expect(la.k2).toBe(0); // a tabela mostra o que chegou, sem inventar
    // Com algum multi-kill gravado na partida, nada é estimado.
    const real = [st("a", 1, 20, { k2: 0, kills: 28, deaths: 8 }), st("b", 1, 20, { k2: 1, kills: 10, deaths: 15 })];
    const [ra] = scoreboard([pl("a"), pl("b")], real, null, maps).filter((l) => l.playerId === "a");
    expect(ra.impact).toBe(semEstimativa);
  });

  it("B11/B12 completa com fator = oficial; antecipada, incompleta ou sem fator = estimado", async () => {
    const { matchSituation, officialMatch, estimatedReason } = await import("./history");
    const ok = [st("a", 1, 20)];
    expect(matchSituation([{ order: 1, scoreA: 13, scoreB: 7 }], ok)).toBe("completa");
    expect(officialMatch("completa", [pl("a")])).toBe(true);
    expect(estimatedReason("completa", true)).toBeNull();
    expect(officialMatch("completa", [{ ...pl("a"), perfFactor: null }])).toBe(false);
    expect(matchSituation([{ order: 1, scoreA: 8, scoreB: 3 }], [st("a", 1, 11)])).toBe("antecipada");
    expect(matchSituation([{ order: 1, scoreA: 13, scoreB: 7 }], [st("a", 1, 19)])).toBe("incompleta");
    expect(matchSituation([{ order: 1, scoreA: null, scoreB: null }], [st("a", 1, 20)])).toBe("incompleta");
    expect(matchSituation([{ order: 1, scoreA: 16, scoreB: 14 }], [st("a", 1, 30)])).toBe("completa");
    expect(matchSituation([], [])).toBeNull();
  });
});
