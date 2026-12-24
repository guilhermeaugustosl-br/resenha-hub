import { describe, expect, it } from "vitest";
import type { CsRole } from "./cs-roles";
import type { DraftView } from "./draft-db";
import { balanceLevel, buildDraftRoom, type DraftRoomInput, type DraftRoomPlayer } from "./draft-room";
import { recommendPicks } from "./team-engine";
import type { Team } from "./veto";

const player = (id: string, main: CsRole | null = null, over: Partial<DraftRoomPlayer> = {}): DraftRoomPlayer => ({
  id,
  nickname: id,
  avatarUrl: null,
  isTest: false,
  rp: 1000,
  roles: { main, alt: null },
  played: 10,
  wins: 5,
  statMatches: 10,
  kd: 1,
  adr: 80,
  rating: null,
  ...over,
});

const players = [
  player("capA", "rifler", { rating: { avg: 1.2, valid: 8, eligible: true } }),
  player("capB", "igl"),
  player("awp", "awper", { rp: 1100, rating: { avg: 1.01, valid: 2, eligible: false } }),
  player("sup", "support", { rp: 1050 }),
  player("ent", "entry"),
  player("nov", null, { played: 0, wins: 0, statMatches: 0, kd: null, adr: null }),
];
const skills = new Map(players.map((p, i) => [p.id, { mu: 20.125 - i, sigma: 5.375 }]));

const picksOf = (...ids: string[]): DraftView["picks"] =>
  ids.map((playerId, i) => ({ pickNo: i + 1, team: (i % 2 ? "B" : "A") as Team, playerId }));

const draft = (over: Partial<DraftView> = {}): DraftView => ({
  phase: "picking",
  round: 1,
  evenTeam: "A",
  oddTeam: "B",
  chosen: { A: true, B: true },
  numbers: { A: 2, B: 2 },
  myNumber: null,
  firstPick: "A",
  turn: "A",
  picks: [],
  ...over,
});
const room = (over: Partial<DraftRoomInput> = {}) =>
  buildDraftRoom({
    draft: draft(),
    captains: { A: "capA", B: "capB" },
    players,
    skills,
    viewerId: "capA",
    canManage: false,
    ...over,
  });

describe("faixas de equilíbrio", () => {
  it.each([
    [0.5, "balanced"],
    [0.554, "balanced"], // aparece 55%
    [0.556, "slight"], // aparece 56%
    [0.38, "slight"],
    [0.62, "slight"],
    [0.63, "uneven"],
    [0.37, "uneven"],
  ])("%s é %s", (winA, level) => expect(balanceLevel(winA)).toBe(level));
});

describe("estado do draft", () => {
  it("par ou ímpar: sem previsão e sem sugestões; só capitão que não escolheu manda número", () => {
    const parity = draft({ phase: "parity", chosen: { A: true, B: false }, numbers: null, myNumber: 3, firstPick: null, turn: null });
    const a = room({ draft: parity });
    expect(a).toMatchObject({ forecast: null, suggestions: null, myNumber: 3, viewer: { canChooseNumber: false, canPick: false } });
    const b = room({ draft: { ...parity, myNumber: null }, viewerId: "capB" });
    expect(b.viewer).toMatchObject({ team: "B", isCaptain: true, canChooseNumber: true });
    // Número que chegasse por engano na visão de quem não é capitão não sai.
    expect(room({ draft: parity, viewerId: "sup" }).myNumber).toBeNull();
  });

  it("times na ordem das escolhas e disponíveis do maior RP para o menor", () => {
    const v = room({ draft: draft({ picks: picksOf("ent", "sup"), turn: "A" }) });
    expect(v.teams.A.playerIds).toEqual(["capA", "ent"]);
    expect(v.teams.B.playerIds).toEqual(["capB", "sup"]);
    expect(v.available).toEqual(["awp", "nov"]);
    expect(v.totalPicks).toBe(4);
  });

  it("funções cobertas, que faltam e quem não informou", () => {
    const v = room({ draft: draft({ picks: picksOf("awp", "nov"), turn: "A" }) });
    expect(v.teams.A.assigned).toEqual({ capA: "rifler", awp: "awper" });
    expect(v.teams.A.covered).toEqual(["awper"]);
    expect(v.teams.A.missing).not.toContain("awper");
    expect(v.teams.B.missing).toContain("awper");
    expect(v.teams.B.unknown).toBe(1);
    expect(v.teams.B.assigned).toEqual({ capB: "igl" });
  });

  it("Rating do time só com quem tem Rating; sem ninguém fica vazio", () => {
    const v = room({ draft: draft({ picks: picksOf("awp"), turn: "B" }) });
    expect(v.teams.A.rating).toEqual({ avg: 1.11, players: 2 });
    expect(v.teams.B.rating).toBeNull();
  });

  it("sugestões iguais às do motor e só para o capitão da vez", () => {
    const v = room();
    const engine = recommendPicks({
      teams: {
        A: [{ ...players[0], ...skills.get("capA")! }],
        B: [{ ...players[1], ...skills.get("capB")! }],
      },
      available: v.available.map((id) => ({ ...v.players[id], ...skills.get(id)! })),
      turn: "A",
    });
    expect(v.suggestions).toEqual(
      engine.map(({ playerId, win, newRoles, lowData, reason }) =>
        expect.objectContaining({ playerId, win, newRoles, lowData, reason }),
      ),
    );
    expect(v.suggestions).toHaveLength(3);
    for (const viewerId of ["capB", "sup", "fora"]) expect(room({ viewerId, canManage: true }).suggestions).toBeNull();
  });

  it("a sugestão diz o que o outro time ganharia, sem contar função que ele já cobre", () => {
    const rival = (v: ReturnType<typeof room>) => Object.fromEntries(v.suggestions!.map((s) => [s.playerId, s.rivalRoles]));
    // O time B já tem support: só o AWPer e o Entry acrescentariam algo a ele.
    const a = rival(room({ draft: draft({ picks: picksOf("nov", "sup"), turn: "A" }) }));
    expect(a).toEqual({ awp: ["awper"], ent: ["entry"] });
    // Quem não informou função não promete nada a ninguém.
    expect(rival(room({ draft: draft({ picks: picksOf("awp", "sup", "ent"), turn: "B" }), viewerId: "capB" }))).toEqual({ nov: [] });
  });

  it("fim: previsão final, sem vez e sem sugestões", () => {
    const v = room({
      draft: draft({ phase: "done", turn: null, picks: picksOf("awp", "sup", "ent", "nov") }),
      canManage: true,
    });
    expect(v.forecast?.final).toBe(true);
    expect(v).toMatchObject({ turn: null, suggestions: null, available: [] });
    expect(v.viewer).toMatchObject({ canConfirm: true, canUndo: true, canResetParity: false, canPick: false });
  });

  it("μ e σ não saem, nem com outro nome", () => {
    const json = JSON.stringify(room());
    expect(json).not.toMatch(/"(mu|sigma)/i);
    for (const { mu, sigma } of skills.values()) {
      expect(json).not.toContain(String(mu));
      expect(json).not.toContain(String(sigma));
    }
  });
});
