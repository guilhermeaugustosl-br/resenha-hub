import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import {
  fillWithTestPlayersTx,
  purgeTestDataTx,
  setLevelTx,
  setRoleTx,
} from "./admin-db";
import { levelToRating, ratingToLevel } from "./levels";
import { checkInTx, joinLobbyTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { ranking } from "./ranking-db";
import { finishMatchTx, saveMapScoreTx } from "./result-db";
import { drawMapsTx } from "./veto-db";

let db: AnyDb;
let admin: string;
let real: string;

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  const [a] = await db
    .insert(schema.players)
    .values({ nickname: "Sadzera", role: "admin" })
    .returning({ id: schema.players.id });
  const [r] = await db
    .insert(schema.players)
    .values({ nickname: "Real" })
    .returning({ id: schema.players.id });
  admin = a.id;
  real = r.id;
}, 30_000);

const player = async (id: string) =>
  (await db.select().from(schema.players).where(eq(schema.players.id, id)))[0];

describe("admin de jogadores e dados de teste (PGlite)", () => {
  it("nível 1 a 10 vira nota e volta", () => {
    expect(levelToRating(1).mu).toBe(15);
    expect(levelToRating(10).mu).toBe(35);
    for (let l = 1; l <= 10; l++)
      expect(ratingToLevel(levelToRating(l).mu)).toBe(l);
    expect(() => levelToRating(11)).toThrow();
  });

  it("nível e papel", async () => {
    expect((await setLevelTx(db, real, 8)).ok).toBe(true);
    expect((await player(real)).ratingMu).toBeCloseTo(levelToRating(8).mu);
    expect((await setLevelTx(db, real, 0)).ok).toBe(false);
    expect((await setRoleTx(db, admin, real, "organizer")).ok).toBe(true);
    expect((await player(real)).role).toBe("organizer");
    expect((await setRoleTx(db, admin, admin, "member")).ok).toBe(false);
    expect((await setRoleTx(db, real, admin, "member")).ok).toBe(false); // organizador não rebaixa admin
  });

  it("completa lobby com teste, joga, entra no ranking só quem é real, e a limpeza desfaz tudo", async () => {
    const [l] = await db
      .insert(schema.lobbies)
      .values({ createdBy: admin })
      .returning({ id: schema.lobbies.id });
    await joinLobbyTx(db, l.id, admin);
    await joinLobbyTx(db, l.id, real);
    const r = await fillWithTestPlayersTx(db, l.id);
    expect(r).toEqual({ ok: true, count: 8 });
    const [{ s }] = await db
      .select({ s: schema.lobbies.status })
      .from(schema.lobbies)
      .where(eq(schema.lobbies.id, l.id));
    expect(s).toBe("full");

    // Teste confirma sozinho; os reais ainda precisam do check-in.
    expect((await startBalancingTx(db, l.id)).ok).toBe(false);
    expect((await checkInTx(db, l.id, admin)).ok).toBe(true);
    expect((await checkInTx(db, l.id, real)).ok).toBe(true);

    const before = await player(real);
    expect((await startBalancingTx(db, l.id)).ok).toBe(true);
    await confirmTeamsTx(db, l.id);
    await drawMapsTx(db, l.id);
    await saveMapScoreTx(db, l.id, 1, 13, 4);
    expect((await finishMatchTx(db, l.id)).ok).toBe(true);
    // Partida em andamento: espera acabar. Encerrada: refaz a partida.
    expect((await setLevelTx(db, real, 3)).ok).toBe(true);

    const rank = await ranking(db);
    expect(rank.map((x) => x.nickname).sort()).toEqual(["Real", "Sadzera"]);
    expect(rank.every((x) => x.played === 1)).toBe(true);
    expect(rank.reduce((n, x) => n + x.wins, 0)).toBeLessThanOrEqual(2);

    // Segundo lobby reaproveita os mesmos jogadores de teste.
    const [l2] = await db
      .insert(schema.lobbies)
      .values({ createdBy: admin })
      .returning({ id: schema.lobbies.id });
    expect(await fillWithTestPlayersTx(db, l2.id)).toEqual({ ok: true, count: 10 });
    expect(
      (
        await db
          .select()
          .from(schema.players)
          .where(eq(schema.players.isTest, true))
      ).length,
    ).toBe(10);

    const purge = await purgeTestDataTx(db);
    expect(purge).toEqual({ ok: true, count: 10 });
    expect(await db.select().from(schema.players)).toHaveLength(2);
    expect(await db.select().from(schema.matches)).toHaveLength(0);
    expect(await db.select().from(schema.lobbies)).toHaveLength(0);
    const after = await player(real);
    // Volta ao rating de partida, que agora é o nível 3 escolhido depois.
    expect(before.ratingMu).toBe(25);
    expect(after.ratingMu).toBeCloseTo(levelToRating(3).mu, 10);
    expect(after.ratingSigma).toBeCloseTo(levelToRating(3).sigma, 10);
    expect(await ranking(db)).toHaveLength(0);
  });
});
