import { describe, expect, it } from "vitest";
import { allSplits, balanceTeams, winChance } from "./balance";
import { CS_ROLE_KEYS, type CsRole } from "./cs-roles";
import { other } from "./draft";
import {
  balanceWithRoles,
  fitRoles,
  PICK_MARGIN,
  projectWinA,
  rankPicks,
  recommendPicks,
  teamAlerts,
  type DraftState,
  type EnginePlayer,
} from "./team-engine";
import type { Team } from "./veto";

const p = (id: string, mu = 15, main: CsRole | null = null, alt: CsRole | null = null, played = 10): EnginePlayer => ({
  id,
  mu,
  sigma: 5,
  roles: { main, alt },
  played,
});

/** Sorteio com semente fixa: os números dos testes não mudam entre execuções. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const ten = [
  p("capA", 18, "rifler", "entry"),
  p("capB", 18, "rifler", "support"),
  p("awp1", 17, "awper"),
  p("awp2", 16, "awper", "rifler"),
  p("sup", 15, "support"),
  p("igl", 15, "igl"),
  p("lurk", 14, "lurker"),
  p("entry", 14, "entry"),
  p("semfuncao", 14),
  p("anchor", 13, "anchor", "support"),
];
const start = (players: EnginePlayer[], turn: Team = "A"): DraftState => ({
  teams: { A: [players[0]], B: [players[1]] },
  available: players.slice(2),
  turn,
});
const pick = (s: DraftState, id: string): DraftState => ({
  teams: { ...s.teams, [s.turn]: [...s.teams[s.turn], s.available.find((x) => x.id === id)!] },
  available: s.available.filter((x) => x.id !== id),
  turn: other(s.turn),
});
type Choose = (s: DraftState) => string;
const strongestFree: Choose = (s) => s.available.reduce((m, x) => (x.mu > m.mu ? x : m)).id;
const followEngine: Choose = (s) => recommendPicks(s)[0].playerId;
function play(s: DraftState, a: Choose, b: Choose): DraftState {
  while (s.available.length) s = pick(s, (s.turn === "A" ? a : b)(s));
  return s;
}

describe("encaixe de funções", () => {
  it("cada jogador ocupa uma função só, mesmo com secundária", () => {
    const fit = fitRoles([p("x", 15, "awper", "support")]);
    expect(fit.covered).toEqual(["awper"]);
    expect(fit.missing).toContain("support");
  });

  it("usa a secundária quando ela cobre o que falta", () => {
    const fit = fitRoles([p("x", 15, "awper"), p("y", 15, "awper", "support")]);
    expect(fit.assigned.get("x")).toBe("awper");
    expect(fit.assigned.get("y")).toBe("support");
    expect(fit.extraAwpers).toBe(0);
  });

  it("no empate prefere a principal", () => {
    expect(fitRoles([p("x", 15, "entry", "lurker")]).assigned.get("x")).toBe("entry");
  });

  it("time vazio e time sem funções não quebram nem inventam", () => {
    expect(fitRoles([])).toMatchObject({ covered: [], unknown: 0, score: 0 });
    expect(fitRoles([p("x"), p("y")])).toMatchObject({ covered: [], unknown: 2, score: 0 });
  });
});

describe("alertas do time", () => {
  const alerts = (t: EnginePlayer[]) => teamAlerts(fitRoles(t), t.length);

  it("excesso de AWPer só quando ninguém tem outra função para ocupar", () => {
    expect(alerts([p("a", 15, "awper"), p("b", 15, "awper")])).toEqual([
      { kind: "excess", text: "2 AWPers sem outra função para ocupar" },
    ]);
    expect(alerts([p("a", 15, "awper"), p("b", 15, "awper", "rifler")])).toEqual([]);
  });

  it("ausência de Support com todos informados é falta", () => {
    const t = [p("a", 15, "awper"), p("b", 15, "entry"), p("c", 15, "igl"), p("d", 15, "lurker"), p("e", 15, "rifler")];
    expect(alerts(t)).toEqual([{ kind: "missing", text: "Sem Support" }]);
  });

  it("com gente sem função não afirma que falta", () => {
    const t = [p("a", 15, "awper"), p("b", 15, "entry"), p("c", 15, "igl"), p("d", 15, "lurker"), p("e")];
    expect(alerts(t)).toEqual([{ kind: "unknown", text: "Support: não informado (1 sem função)" }]);
  });

  it("time incompleto ainda não recebe alerta de falta", () => {
    expect(alerts([p("a", 15, "awper")])).toEqual([]);
  });
});

describe("sugestões do draft", () => {
  it("três sugestões entre os disponíveis, sem capitães, com motivo", () => {
    const s = start(ten);
    const recs = recommendPicks(s);
    expect(recs).toHaveLength(3);
    for (const r of recs) {
      expect(s.available.some((x) => x.id === r.playerId)).toBe(true);
      expect(r.reason).toMatch(/Final previsto: \d+% a \d+%\./);
    }
    expect(rankPicks(s)).toHaveLength(8);
  });

  it("entre escolhas equilibradas, prefere quem cobre a função que falta", () => {
    const players = [p("capA", 15, "awper"), p("capB", 15, "entry"), ...["r1", "r2", "r3"].map((id) => p(id, 15, "rifler")), p("sup", 15, "support")];
    const [first] = recommendPicks(start(players));
    expect(first.playerId).toBe("sup");
    expect(first.newRoles).toEqual(["support"]);
    expect(first.reason).toBe("Seu time passa a cobrir Support. Final previsto: 50% a 50%.");
  });

  it("o melhor jogador nem sempre é a melhor escolha: equilíbrio vem antes", () => {
    // O time A já tem o capitão mais forte; pegar o craque desequilibra.
    const players = [p("capA", 24), p("capB", 15), p("craque", 25, "awper"), p("medio", 16), p("c", 15), p("d", 15)];
    const ranked = rankPicks(start(players));
    const star = ranked.find((r) => r.playerId === "craque")!;
    expect(ranked[0].playerId).not.toBe("craque");
    expect(ranked[0].gap).toBeLessThan(star.gap);
    // E a função nova dele não compra o desequilíbrio.
    expect(star.fitGain).toBeGreaterThan(ranked[0].fitGain);
  });

  it("a primeira sugestão fica sempre a até 2 pontos da mais equilibrada", () => {
    let s = start(ten);
    while (s.available.length) {
      const ranked = rankPicks(s);
      expect(ranked[0].gap).toBeLessThanOrEqual(Math.min(...ranked.map((r) => r.gap)) + PICK_MARGIN + 1e-6);
      s = pick(s, ranked[0].playerId);
    }
  });

  it("recalcula depois de cada escolha", () => {
    const s = start(ten);
    const sup = (x: DraftState) => rankPicks(x).find((r) => r.playerId === "sup")!;
    expect(sup(s).newRoles).toContain("support");
    // A pega o anchor/support; na próxima vez do A, o Support puro não cobre nada novo.
    const later = pick(pick(s, "anchor"), "awp1");
    expect(later.turn).toBe("A");
    expect(sup(later).newRoles).toEqual([]);
    expect(rankPicks(later).some((r) => ["anchor", "awp1"].includes(r.playerId))).toBe(false);
  });

  it("escolha manual fora das sugestões é aceita e o motor segue dali", () => {
    let s = start(ten);
    while (s.available.length) s = pick(s, rankPicks(s).at(-1)!.playerId);
    expect(s.teams.A).toHaveLength(5);
    expect(s.teams.B).toHaveLength(5);
    expect(recommendPicks(s)).toEqual([]);
    expect(projectWinA(s)).toBeCloseTo(winChance(s.teams.A, s.teams.B), 10);
  });

  it("a chance é do ponto de vista de quem escolhe", () => {
    const strongB = [p("capA", 15), p("capB", 30), p("c", 15), p("d", 15)];
    expect(rankPicks(start(strongB, "A"))[0].win).toBeLessThan(0.5);
    expect(rankPicks(start(strongB, "B"))[0].win).toBeGreaterThan(0.5);
  });

  it("ninguém com função: sugere pelo equilíbrio e diz que não foi informada", () => {
    const recs = recommendPicks(start(ten.map((x) => ({ ...x, roles: { main: null, alt: null } }))));
    expect(recs).toHaveLength(3);
    for (const r of recs) expect(r.reason).toMatch(/^Não informou função\./);
  });

  it("avisa AWPer sobrando e poucos dados", () => {
    const players = [p("capA", 15, "awper"), p("capB"), p("awp", 15, "awper", null, 1), p("c")];
    const r = rankPicks(start(players)).find((x) => x.playerId === "awp")!;
    expect(r.fitGain).toBe(-1);
    expect(r.reason).toBe("Seu time ficaria com AWPer sobrando. Final previsto: 50% a 50%. Poucos dados: menos de 3 partidas.");
  });

  it("a ordem dos disponíveis não muda o resultado", () => {
    const s = start(ten);
    const ids = (x: DraftState) => rankPicks(x).map((r) => r.playerId);
    expect(ids({ ...s, available: [...s.available].reverse() })).toEqual(ids(s));
  });
});

describe("Balanceado com funções", () => {
  it("5x5, capitães separados e equilíbrio dentro da margem", () => {
    const apart = ["capA", "capB"] as const;
    const best = Math.min(
      ...allSplits(ten)
        .filter((s) => s.teamA.includes("capA") !== s.teamA.includes("capB"))
        .map((s) => Math.abs(s.winA - 0.5)),
    );
    const random = seeded(3);
    for (let i = 0; i < 20; i++) {
      const s = balanceWithRoles(ten, { apart, random });
      expect(s.teamA).toHaveLength(5);
      expect(new Set([...s.teamA, ...s.teamB]).size).toBe(10);
      expect(s.teamA.includes("capA")).not.toBe(s.teamA.includes("capB"));
      expect(Math.abs(s.winA - 0.5)).toBeLessThanOrEqual(best + 0.01 + 1e-6);
      const team = (ids: string[]) => ids.map((id) => ten.find((x) => x.id === id)!);
      expect(s.winA).toBeCloseTo(winChance(team(s.teamA), team(s.teamB)), 10);
    }
  });

  it("separa os dois AWPers quando o equilíbrio é o mesmo", () => {
    const players = [p("w1", 15, "awper"), p("w2", 15, "awper"), ...Array.from({ length: 8 }, (_, i) => p(`n${i}`, 15, "rifler"))];
    const random = seeded(5);
    for (let i = 0; i < 20; i++) {
      const s = balanceWithRoles(players, { random });
      expect(s.teamA.includes("w1")).not.toBe(s.teamA.includes("w2"));
    }
  });

  it("sortear de novo não repete a divisão atual, nem espelhada", () => {
    const random = seeded(7);
    let current = balanceWithRoles(ten, { random });
    for (let i = 0; i < 20; i++) {
      const next = balanceWithRoles(ten, { random, exclude: current.teamA });
      const key = (t: string[]) => [...t].sort().join();
      expect([key(next.teamA), key(next.teamB)]).not.toContain(key(current.teamA));
      current = next;
    }
  });
});

describe("comparação com o balanceamento e o draft atuais (sorteio fixo)", () => {
  const random = seeded(1);
  const any = () => CS_ROLE_KEYS[Math.floor(random() * CS_ROLE_KEYS.length)];
  const lobbies = Array.from({ length: 60 }, () =>
    Array.from({ length: 10 }, (_, i) => {
      const main = any();
      const alt = any();
      return p(`p${i}`, 13 + random() * 6, main, alt === main ? null : alt);
    }),
  );
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const gap = (w: number) => Math.abs(w - 0.5);
  const cover = (t: EnginePlayer[]) => fitRoles(t).score;

  it("draft: seguir as sugestões equilibra muito mais do que pegar sempre o mais forte", () => {
    const end = (a: Choose, b: Choose) =>
      lobbies.map((l) => play(start(l), a, b)).map((s) => ({
        gap: gap(winChance(s.teams.A, s.teams.B)),
        roles: cover(s.teams.A) + cover(s.teams.B),
      }));
    const today = end(strongestFree, strongestFree);
    const engine = end(followEngine, followEngine);
    expect(mean(engine.map((x) => x.gap))).toBeLessThan(mean(today.map((x) => x.gap)) / 2);
    expect(mean(engine.map((x) => x.roles))).toBeGreaterThan(mean(today.map((x) => x.roles)));
  });

  it("Balanceado: cobre mais funções sem piorar o equilíbrio", () => {
    const team = (l: EnginePlayer[], ids: string[]) => ids.map((id) => l.find((x) => x.id === id)!);
    const run = (split: typeof balanceWithRoles) =>
      lobbies.map((l) => {
        const s = split(l, { apart: ["p0", "p1"], random });
        return { gap: gap(s.winA), roles: cover(team(l, s.teamA)) + cover(team(l, s.teamB)) };
      });
    const today = run(balanceTeams);
    const engine = run(balanceWithRoles);
    expect(mean(engine.map((x) => x.gap))).toBeLessThan(mean(today.map((x) => x.gap)) + 0.005);
    expect(mean(engine.map((x) => x.roles))).toBeGreaterThan(mean(today.map((x) => x.roles)));
  });
});
