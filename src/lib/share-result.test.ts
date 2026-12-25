import { describe, expect, it } from "vitest";
import { matchMvp, scoreboard, type MatchPlayerInfo, type StatRow } from "./history";
import { shareResult } from "./share-result";

const players: MatchPlayerInfo[] = (["a1", "a2", "b1", "b2"] as const).map((id) => ({
  playerId: `id-${id}`,
  nickname: id.toUpperCase(),
  team: id[0] === "a" ? "A" : "B",
  muBefore: 25,
  sigmaBefore: 8,
  muAfter: 26,
  sigmaAfter: 7,
  avatarUrl: "https://foto.exemplo/x.webp",
  perfFactor: 1,
}));
const stat = (playerId: string, kills: number, roundsPlayed = 20): StatRow => ({
  playerId, mapOrder: 1, kills, deaths: 10, assists: 3, damage: kills * 90, headshotKills: 4, roundsPlayed, mvps: 1, k2: 2,
});
const stats = [stat("id-a1", 12), stat("id-a2", 9), stat("id-b1", 25), stat("id-b2", 30, 5)];
const maps = [{ order: 1, name: "Dust II", slug: "de_dust2", scoreA: 7, scoreB: 13, pickedBy: null, teamAStartSide: null }];
const match = { winner: "B" as const, finished: true, format: "bo1" as const, practice: false, finishedAt: new Date("2026-12-25T01:30:00Z"), maps };
const lines = scoreboard(players, stats, null, maps);
const rp = new Map([
  ["id-a1", { before: 1000, after: 978, delta: -22 }],
  ["id-a2", { before: 1000, after: 970, delta: -30 }],
  ["id-b1", { before: 1000, after: 1044, delta: 44 }],
]);
const base = { match, lines, mvp: matchMvp(lines), situation: "completa" as const, official: true, rp, teamName: { A: "Time A1", B: "Time B1" }, score: { A: 7, B: 13 } };

describe("dados da imagem do resultado", () => {
  it("partida completa: vencedor primeiro, números iguais aos da página", () => {
    const r = shareResult(base)!;
    expect(r.winner).toMatchObject({ name: "Time B1", score: 13 });
    expect(r.loser).toMatchObject({ name: "Time A1", score: 7 });
    expect(r.maps).toEqual([{ name: "Dust II", slug: "de_dust2", winner: 13, loser: 7 }]);
    const b1 = r.winner.players.find((p) => p.nickname === "B1")!;
    expect(b1).toEqual({
      nickname: "B1", kda: "25/10/3", rating: lines.find((l) => l.nickname === "B1")!.impact, fewRounds: false, rp: 44, mvp: true,
    });
    expect(r.mvp).toMatchObject({ nickname: "B1", teamName: "Time B1" });
    // Horário de Brasília: 25/12 01:30 UTC ainda é dia 24.
    expect(r.date).toBe("24/12/2026");
    expect(r.fileName).toBe("resenha-hub-dust-ii-24-12-2026.png");
  });

  it("jogador sem RP fica sem valor; não usa a variação do OpenSkill", () => {
    const r = shareResult(base)!;
    expect(lines.find((l) => l.nickname === "B2")!.ratingDelta).not.toBeNull();
    expect(r.winner.players.find((p) => p.nickname === "B2")!.rp).toBeNull();
    const semRp = shareResult({ ...base, rp: undefined })!;
    expect(semRp.hasRp).toBe(false);
    expect([...semRp.winner.players, ...semRp.loser.players].every((p) => p.rp === null)).toBe(true);
  });

  it("Rating e MVP estimados não entram na arte; K/D/A e RP continuam", () => {
    const r = shareResult({ ...base, situation: "sem-multikills", official: false })!;
    expect(r).toMatchObject({ mvp: null, hasKda: true, hasRating: false, hasRp: true, note: "Sem Rating e MVP oficiais nesta partida." });
    expect(r.winner.players.every((p) => !p.mvp && p.rating === null && p.kda !== null)).toBe(true);
  });

  it("stats incompletas: nem K/D/A", () => {
    const r = shareResult({ ...base, situation: "incompleta", official: false })!;
    expect(r).toMatchObject({ mvp: null, hasKda: false, hasRating: false, hasRp: true });
    expect(r.winner.players.every((p) => p.kda === null)).toBe(true);
  });

  it("treino: nunca tem MVP; Rating só com os dados completos", () => {
    const treino = { ...base, official: false, rp: undefined, match: { ...match, practice: true } };
    expect(shareResult(treino)).toMatchObject({ hasRating: true, hasRp: false, mvp: null });
    expect(shareResult({ ...treino, situation: "sem-multikills" })).toMatchObject({ hasRating: false, mvp: null });
    // Mesmo com fator gravado por engano, treino não ganha MVP.
    expect(shareResult({ ...treino, official: true })!.mvp).toBeNull();
  });

  it("sem stats do servidor: sem K/D/A, Rating nem MVP", () => {
    const vazio = scoreboard(players, [], null, maps);
    const r = shareResult({ ...base, lines: vazio, situation: null, mvp: matchMvp(vazio) })!;
    expect(r).toMatchObject({ hasKda: false, hasRating: false, hasRp: true, mvp: null });
    expect(r.winner.players[0]).toMatchObject({ kda: null, rating: null });
  });

  it("em andamento ou anulada: não há o que compartilhar", () => {
    expect(shareResult({ ...base, match: { ...match, winner: null } })).toBeNull();
    expect(shareResult({ ...base, match: { ...match, finished: false } })).toBeNull();
  });

  it("não leva id nem foto dos jogadores para o navegador", () => {
    const json = JSON.stringify(shareResult(base));
    expect(json).not.toContain("id-");
    expect(json).not.toContain("foto.exemplo");
  });
});
