import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { checkInAll } from "@/test/checkin";
import { createTestDb } from "@/test/pglite";
import { toRp } from "./balance";
import { draftPickTx, draftView, submitParityTx } from "./draft-db";
import { draftRoomView } from "./draft-room-db";
import type { DraftRoomView } from "./draft-room";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import type { Role } from "./permissions";
import { playerCards } from "./player-card-db";
import { ranking } from "./ranking-db";
import { finishMatchTx, saveMapScoreTx } from "./result-db";
import { matchAwards, playerProfile, statsByPlayer } from "./stats-db";
import { recommendPicks, type EnginePlayer } from "./team-engine";
import { drawMapsTx } from "./veto-db";

let db: AnyDb;
let client: { query: (...a: unknown[]) => unknown };
const ids: string[] = [];
let novato: string;
let fila: string;
let organizador: string;
let outroOrganizador: string;
let admin: string;

const add = async (nickname: string, role: Role = "member") => {
  const [p] = await db.insert(schema.players).values({ nickname, role }).returning({ id: schema.players.id });
  return p.id;
};

async function openLobby(players: string[], practice = false) {
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: organizador, format: "bo1", practice })
    .returning({ id: schema.lobbies.id });
  for (const p of players) await joinLobbyTx(db, l.id, p);
  await checkInAll(db, l.id);
  return l.id;
}
const matchOf = async (lobbyId: string) =>
  (await db.select().from(schema.matches).where(eq(schema.matches.lobbyId, lobbyId)))[0];

async function playMatch(practice = false) {
  const lobbyId = await openLobby(ids, practice);
  await startBalancingTx(db, lobbyId);
  await confirmTeamsTx(db, lobbyId);
  await drawMapsTx(db, lobbyId);
  const m = await matchOf(lobbyId);
  await db.insert(schema.matchPlayerMapStats).values(
    ids.map((playerId, i) => ({
      matchId: m.id,
      mapOrder: 1,
      playerId,
      kills: 10 + i,
      deaths: 12,
      assists: 2,
      damage: 1500 + i * 120,
      headshotKills: 6,
      roundsPlayed: 20,
      enemies2k: 2,
      enemies3k: 1,
      mvps: i % 2,
    })),
  );
  expect((await saveMapScoreTx(db, lobbyId, 1, 13, 7)).ok).toBe(true);
  expect((await finishMatchTx(db, lobbyId)).ok).toBe(true);
}

/** Lobby em draft com ids[0] e ids[1] de capitães e o novato entre os disponíveis. */
async function openDraft(players = [...ids.slice(0, 9), novato]) {
  const lobbyId = await openLobby(players);
  const r = await startBalancingTx(db, lobbyId, () => 0, new Date(), [ids[0], ids[1]], "draft");
  expect(r.ok).toBe(true);
  return lobbyId;
}
/** 1 + 1 = par, e o par é do time A: o time A começa. */
async function revealParity(lobbyId: string) {
  await submitParityTx(db, lobbyId, ids[0], 1);
  await submitParityTx(db, lobbyId, ids[1], 1);
}
const see = async (lobbyId: string, id: string, role: Role = "member") =>
  (await draftRoomView(db, lobbyId, { id, role })) as DraftRoomView;

/** Entrada do motor montada direto do banco, para comparar. */
async function engineState(v: DraftRoomView) {
  const rows = new Map((await db.select().from(schema.players)).map((p) => [p.id, p]));
  const of = (id: string): EnginePlayer => {
    const p = rows.get(id)!;
    return { id, mu: p.ratingMu, sigma: p.ratingSigma, roles: { main: p.csRoleMain, alt: p.csRoleAlt }, played: v.players[id].played };
  };
  return {
    teams: { A: v.teams.A.playerIds.map(of), B: v.teams.B.playerIds.map(of) },
    available: v.available.map(of),
    turn: v.turn!,
  };
}

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db as unknown as AnyDb;
  client = t.client as unknown as typeof client;
  organizador = await add("organizador", "organizer");
  outroOrganizador = await add("outro", "organizer");
  admin = await add("admin", "admin");
  for (let i = 0; i < 10; i++) ids.push(await add(`j${i}`));
  novato = await add("novato");
  fila = await add("fila");
  await db.update(schema.players).set({ csRoleMain: "awper", csRoleAlt: "support" }).where(eq(schema.players.id, ids[2]));
  await playMatch();
  await playMatch();
  await playMatch(true); // treino: fora de tudo
}, 90_000);

/** Escolha feita com a tela em dia. */
const pick = async (lobbyId: string, captain: string, playerId: string) => {
  const { id: matchId } = await matchOf(lobbyId);
  const done = await db.select().from(schema.matchDraftPicks).where(eq(schema.matchDraftPicks.matchId, matchId));
  return draftPickTx(db, lobbyId, captain, { playerId, matchId, pickNo: done.length + 1 });
};

describe("Draft Room (PGlite)", () => {
  it("só existe com draft aberto na montagem dos times", async () => {
    expect(await see("00000000-0000-4000-8000-000000000000", ids[0])).toBeNull();
    const aberto = await openLobby(ids);
    expect(await see(aberto, ids[0])).toBeNull();
    await startBalancingTx(db, aberto); // modo Balanceado
    expect(await see(aberto, ids[0])).toBeNull();
  }, 30_000);

  it("números iguais aos do perfil e do ranking", async () => {
    const v = await see(await openDraft(), ids[3]);
    const [rank, stats, awards] = await Promise.all([ranking(db), statsByPlayer(db), matchAwards(db)]);
    expect(Object.keys(v.players)).toHaveLength(10);
    let comRating = 0;
    for (const p of Object.values(v.players)) {
      const prof = (await playerProfile(db, p.id))!;
      expect(p).toMatchObject({
        nickname: prof.nickname,
        rp: toRp(prof.rating),
        roles: prof.roles,
        played: prof.played,
        wins: prof.wins,
        statMatches: prof.statMatches,
        kd: prof.totals.kd,
        adr: prof.totals.adr,
      });
      const doPerfil = (await matchAwards(db, { playerId: p.id })).rating.get(p.id);
      expect(p.rating?.avg).toBe(doPerfil?.avg);
      expect(p.rating?.avg).toBe(awards.rating.get(p.id)?.avg);
      expect(p.rating?.eligible).toBe(doPerfil?.eligible);
      if (p.rating) comRating++;
      const r = rank.find((x) => x.id === p.id);
      if (p.id === novato) {
        expect(r).toBeUndefined();
        expect(p).toMatchObject({ played: 0, kd: null, adr: null, rating: null });
        continue;
      }
      expect(p.rp).toBe(toRp(r!.rating));
      expect([p.played, p.wins]).toEqual([r!.played, r!.wins]);
      expect([p.kd, p.adr]).toEqual([stats.get(p.id)!.totals.kd, stats.get(p.id)!.totals.adr]);
    }
    expect(comRating).toBe(9);
  }, 30_000);

  it("sigilo do par ou ímpar: cada capitão só vê o próprio número", async () => {
    const lobbyId = await openDraft();
    await submitParityTx(db, lobbyId, ids[0], 4);
    expect(await see(lobbyId, ids[0])).toMatchObject({ myNumber: 4, numbers: null, chosen: { A: true, B: false } });
    for (const [id, role] of [[ids[1], "member"], [ids[3], "member"], [organizador, "organizer"], [admin, "admin"]] as const)
      expect(await see(lobbyId, id, role)).toMatchObject({ myNumber: null, numbers: null, forecast: null, suggestions: null });
  }, 30_000);

  it("do sorteio ao fim: vez, times, sugestões do motor e previsão igual à gravada", async () => {
    const lobbyId = await openDraft();
    await revealParity(lobbyId);
    for (let n = 0; n < 8; n++) {
      const turn = n % 2 ? "B" : "A";
      const [cap, rival] = n % 2 ? [ids[1], ids[0]] : [ids[0], ids[1]];
      const v = await see(lobbyId, cap);
      expect(v).toMatchObject({ phase: "picking", turn, viewer: { canPick: true, team: turn }, forecast: { final: false } });
      expect(v.picks).toHaveLength(n);
      expect(v.available).toHaveLength(8 - n);
      const motor = recommendPicks(await engineState(v));
      expect(v.suggestions!.map((s) => s.playerId)).toEqual(motor.map((s) => s.playerId));
      v.suggestions!.forEach((s, i) => expect(s.win).toBeCloseTo(motor[i].win, 10));
      expect((await see(lobbyId, rival)).suggestions).toBeNull();
      expect((await pick(lobbyId, cap, v.suggestions![0].playerId)).ok).toBe(true);
    }
    const fim = await see(lobbyId, ids[0]);
    expect(fim).toMatchObject({ phase: "done", turn: null, suggestions: null, available: [], forecast: { final: true } });
    expect(fim.forecast!.winA).toBeCloseTo((await matchOf(lobbyId)).predictedWinA!, 6);
    expect(fim.teams.A.playerIds).toHaveLength(5);
    await confirmTeamsTx(db, lobbyId);
    expect(await see(lobbyId, ids[0])).toBeNull(); // passou da montagem
  }, 60_000);

  it("permissões de cada tipo de usuário", async () => {
    const lobbyId = await openDraft();
    await joinLobbyTx(db, lobbyId, fila);
    await revealParity(lobbyId);
    const nada = { isCaptain: false, canPick: false, canChooseNumber: false, canResetParity: false, canConfirm: false, canUndo: false };
    const gere = { ...nada, team: null, canResetParity: true, canUndo: true };
    expect((await see(lobbyId, ids[0])).viewer).toEqual({ ...nada, team: "A", isCaptain: true, canPick: true });
    expect((await see(lobbyId, ids[1])).viewer).toEqual({ ...nada, team: "B", isCaptain: true });
    expect((await see(lobbyId, ids[3])).viewer).toEqual({ ...nada, team: null });
    expect((await see(lobbyId, fila)).viewer).toEqual({ ...nada, team: null });
    expect((await see(lobbyId, outroOrganizador, "organizer")).viewer).toEqual({ ...nada, team: null });
    expect((await see(lobbyId, organizador, "organizer")).viewer).toEqual(gere);
    expect((await see(lobbyId, admin, "admin")).viewer).toEqual(gere);

    await pick(lobbyId, ids[0], ids[3]);
    expect((await see(lobbyId, ids[3])).viewer).toEqual({ ...nada, team: "A" });
    expect((await see(lobbyId, organizador, "organizer")).viewer).toEqual({ ...gere, canResetParity: false });
  }, 30_000);

  it("μ e σ não saem para ninguém, em nenhuma fase", async () => {
    const lobbyId = await openDraft();
    const secretos = (await db.select().from(schema.players))
      .filter((p) => ids.includes(p.id))
      .flatMap((p) => [p.ratingMu, p.ratingSigma]);
    const numeros = (x: unknown): number[] =>
      typeof x === "number" ? [x] : x && typeof x === "object" ? Object.values(x).flatMap(numeros) : [];
    const confere = async () => {
      for (const [id, role] of [[ids[0], "member"], [ids[3], "member"], [organizador, "organizer"], [admin, "admin"]] as const) {
        const v = await see(lobbyId, id, role);
        expect(JSON.stringify(v)).not.toMatch(/mu"|sigma|muBefore/i);
        for (const n of numeros(v)) for (const s of secretos) expect(Math.abs(n - s)).toBeGreaterThan(1e-9);
      }
    };
    await confere();
    await revealParity(lobbyId);
    await confere();
    await pick(lobbyId, ids[0], ids[2]);
    await confere();
  }, 30_000);

  it("número de consultas fixo, sem refazer a conta do RP, e nada é gravado", async () => {
    const lobbyId = await openDraft();
    await revealParity(lobbyId);
    const spy = vi.spyOn(client, "query");
    await see(lobbyId, ids[0]);
    const inicio = spy.mock.calls.length;
    const textos = spy.mock.calls.map((c) => String(c[0]));
    expect(textos.filter((t) => !/^\s*select/i.test(t))).toEqual([]);
    // Além das cartas (que já trazem RP e Rating): o lobby, os confirmados e o draft.
    const m = await matchOf(lobbyId);
    spy.mockClear();
    await draftView(db, m.id, "A");
    await playerCards(db, [...ids.slice(0, 9), novato]);
    expect(inicio).toBe(spy.mock.calls.length + 2);
    spy.mockRestore();
    for (let n = 0; n < 4; n++) {
      const cap = ids[n % 2];
      await pick(lobbyId, cap, (await see(lobbyId, cap)).available[0]);
    }
    const spy2 = vi.spyOn(client, "query");
    await see(lobbyId, ids[0]);
    expect(spy2.mock.calls.length).toBe(inicio);
    spy2.mockRestore();
  }, 30_000);
});
