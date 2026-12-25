import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import type { AnyDb } from "./lobby-db";
import { searchAll, searchMatches, searchPlayers } from "./search-db";

let db: AnyDb;
const id: Record<string, string> = {};
const NICKS = ["S L A Y D E", "Bala", "Balão", "João_1", "100%", "Cacau", "Dentinho", "Espeto", "Farofa", "Gordo"];
const now = new Date("2026-12-25T04:00:00Z");
const matchId: Record<string, string> = {};

async function addPlayer(nickname: string, extra: Partial<typeof schema.players.$inferInsert> = {}) {
  const [p] = await db.insert(schema.players).values({ nickname, ...extra }).returning({ id: schema.players.id });
  id[nickname] = p.id;
}

/** Partida gravada direto: os dois primeiros de cada lado são capitães. */
async function addMatch(
  key: string,
  a: string[],
  b: string[],
  maps: [slug: string, a: number | null, b: number | null][],
  extra: Partial<typeof schema.matches.$inferInsert> = {},
) {
  const format = maps.length > 1 ? "bo3" : "bo1";
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: id.Bala, format, status: "finished", practice: extra.practice ?? false })
    .returning({ id: schema.lobbies.id });
  const [m] = await db
    .insert(schema.matches)
    .values({ lobbyId: l.id, format, captainA: id[a[0]], captainB: id[b[0]], winner: "A", finishedAt: new Date("2026-12-21T23:00:00Z"), ...extra })
    .returning({ id: schema.matches.id });
  matchId[key] = m.id;
  for (const [team, list] of [["A", a], ["B", b]] as const)
    for (const n of list) await db.insert(schema.matchPlayers).values({ matchId: m.id, playerId: id[n], team, muBefore: 25, sigmaBefore: 8 });
  for (const [i, [slug, scoreA, scoreB]] of maps.entries()) {
    const [map] = await db.select({ id: schema.maps.id }).from(schema.maps).where(eq(schema.maps.slug, slug));
    await db.insert(schema.matchMaps).values({ matchId: m.id, order: i + 1, mapId: map.id, scoreA, scoreB });
  }
}

const find = async (q: string, me = "Gordo") => (await searchMatches(db, q, id[me], now)).map((m) => Object.keys(matchId).find((k) => m.href.endsWith(matchId[k])));

beforeAll(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  for (const n of NICKS) await addPlayer(n);
  await addPlayer("BalaTeste", { isTest: true });
  await addPlayer("BalaSuspenso", { status: "suspended" });
  await addPlayer("BalaExcluido", { status: "deleted" });
  await db
    .update(schema.players)
    .set({ steamId64: "76561198010000001", csRoleMain: "awper", csRoleAlt: "support" })
    .where(eq(schema.players.id, id.Bala));
  await addMatch("mirage", ["Bala", "Dentinho"], ["Cacau", "Espeto"], [["de_mirage", 13, 9]]);
  await addMatch("md3", ["S L A Y D E", "Bala"], ["Cacau", "Farofa"], [["de_inferno", 13, 11], ["de_dust2", 16, 14], ["de_nuke", null, null]], {
    finishedAt: new Date("2026-12-23T02:00:00Z"), // 22/12 23:00 em Brasília
  });
  await addMatch("treino", ["Espeto"], ["Bala"], [["de_mirage", 7, 13]], { practice: true, winner: "B", finishedAt: new Date("2026-11-10T20:00:00Z") });
  await addMatch("anulada", ["Bala"], ["Cacau"], [["de_mirage", 13, 1]], { winner: null });
  await addMatch("comTeste", ["Bala"], ["BalaTeste"], [["de_mirage", 13, 2]]);
}, 60_000);

describe("busca de jogadores (PGlite)", () => {
  it("só ativos e reais, quem começa com o termo e é mais curto primeiro", async () => {
    expect((await searchPlayers(db, "bala")).map((p) => p.nickname)).toEqual(["Bala", "Balão"]);
    expect((await searchPlayers(db, "ENTI")).map((p) => p.nickname)).toEqual(["Dentinho"]);
  });

  it("acha com e sem acento e espaço, e trata símbolo como letra", async () => {
    for (const q of ["slayde", "S L A Y", "s l a"]) expect((await searchPlayers(db, q)).map((p) => p.nickname)).toEqual(["S L A Y D E"]);
    expect((await searchPlayers(db, "joao_")).map((p) => p.nickname)).toEqual(["João_1"]);
    expect((await searchPlayers(db, "0%")).map((p) => p.nickname)).toEqual(["100%"]);
    for (const q of ["%%", "__", "' or 1=1 --", "\\\\"]) expect(await searchPlayers(db, q)).toEqual([]);
  });

  it("devolve só o que é público, com jogos e vitórias que contam", async () => {
    const [bala] = await searchPlayers(db, "bala");
    // Treino e anulada não contam.
    expect(bala).toEqual({ href: `/jogadores/${id.Bala}`, nickname: "Bala", avatarUrl: null, csRoles: "AWPer / Support", played: 3, wins: 3 });
    const all = JSON.stringify(await searchAll(db, "bala", id.Gordo));
    expect(all).not.toMatch(/7656119|@|steam|userId|"id"/i);
  });

  it("no máximo 5", async () => {
    for (let i = 0; i < 7; i++) await addPlayer(`Zeca${i}`);
    expect(await searchPlayers(db, "zeca")).toHaveLength(5);
  });
});

describe("busca de partidas (PGlite)", () => {
  it("por mapa, nome ou código, mais recentes primeiro", async () => {
    expect(await find("mirage")).toEqual(["mirage", "treino"]);
    expect(await find("dust 2")).toEqual(["md3"]);
    expect(await find("Dust II")).toEqual(["md3"]);
  });

  it("por time e por participante", async () => {
    expect(await find("Time Cacau")).toEqual(["md3", "mirage"]);
    expect(await find("dentinho")).toEqual(["mirage"]);
    expect(await find("slayde")).toEqual(["md3"]);
    expect(await find("bala vs cacau")).toEqual(["md3", "mirage"]);
    expect(await find("farofa mirage")).toEqual([]);
    const [m] = await searchMatches(db, "dentinho", id.Gordo, now);
    expect(m.players).toEqual(["Dentinho"]);
  });

  it("por data em Brasília, sozinha ou com mapa", async () => {
    expect(await find("22/12")).toEqual(["md3"]);
    expect(await find("23/12")).toEqual([]);
    expect(await find("dezembro")).toEqual(["md3", "mirage"]);
    expect(await find("mirage novembro")).toEqual(["treino"]);
  });

  it("por placar do mapa ou da série", async () => {
    expect(await find("9x13")).toEqual(["mirage"]);
    expect(await find("2x0")).toEqual(["md3"]);
    expect(await find("13x8")).toEqual([]);
  });

  it("anulada e partida com jogador de teste ficam fora", async () => {
    const all = await find("bala");
    expect(all).toEqual(["md3", "mirage", "treino"]);
    expect(await find("balateste")).toEqual([]);
  });

  it("mostra o placar do ponto de vista de quem busca", async () => {
    const [fora] = await searchMatches(db, "9x13", id.Gordo, now);
    expect(fora).toMatchObject({ teams: ["Bala", "Cacau"], score: [13, 9], won: null, firstWon: true });
    const [perdeu] = await searchMatches(db, "9x13", id.Espeto, now);
    expect(perdeu).toMatchObject({ teams: ["Cacau", "Bala"], score: [9, 13], won: false, firstWon: false });
    const [serie] = await searchMatches(db, "nuke", id.Bala, now);
    expect(serie).toMatchObject({ score: [2, 0], won: true, format: "bo3", maps: ["Inferno", "Dust II", "Nuke"] });
  });

  it("nada encontrado", async () => {
    expect(await searchAll(db, "xyzxyz", id.Bala)).toEqual({ players: [], matches: [] });
    expect(await searchAll(db, "a", id.Bala)).toEqual({ players: [], matches: [] });
  });
});
