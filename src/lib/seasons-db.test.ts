import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { checkInAll } from "@/test/checkin";
import { createTestDb } from "@/test/pglite";
import { playerAchievements } from "./achievements-db";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { finishMatchTx, saveMapScoreTx } from "./result-db";
import {
  closeSeasonTx,
  getSeason,
  listSeasons,
  openSeasonTx,
  seasonStandings,
} from "./seasons-db";
import { drawMapsTx } from "./veto-db";

let db: AnyDb;
let ids: string[];

/** Joga uma MD1 completa; o time A vence 13 x 5. */
async function play() {
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: ids[0], format: "bo1" })
    .returning({ id: schema.lobbies.id });
  for (const p of ids) await joinLobbyTx(db, l.id, p);
  await checkInAll(db, l.id);
  await startBalancingTx(db, l.id);
  await confirmTeamsTx(db, l.id);
  await drawMapsTx(db, l.id);
  expect((await saveMapScoreTx(db, l.id, 1, 13, 5)).ok).toBe(true);
  expect((await finishMatchTx(db, l.id)).ok).toBe(true);
}

describe("temporadas no banco (PGlite)", () => {
  beforeEach(async () => {
    ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
    ids = [];
    for (let i = 0; i < 10; i++) {
      const [p] = await db
        .insert(schema.players)
        .values({ nickname: `j${i}` })
        .returning({ id: schema.players.id });
      ids.push(p.id);
    }
  }, 30_000);

  it("abre, conta partidas, encerra com campeão e congela a tabela", async () => {
    await play(); // antes da temporada: não conta
    const open = await openSeasonTx(db, "Temporada 1");
    expect(open.ok).toBe(true);
    const seasonId = (open as { id: string }).id;
    expect((await openSeasonTx(db, "Outra")).ok).toBe(false); // só uma ativa

    for (let i = 0; i < 5; i++) await play();
    const season = (await getSeason(db, seasonId))!;
    const live = await seasonStandings(db, season);
    expect(live).toHaveLength(10);
    expect(live.every((r) => r.played === 5)).toBe(true);

    const closed = await closeSeasonTx(db, seasonId);
    expect(closed.ok).toBe(true);
    const after = (await getSeason(db, seasonId))!;
    expect(after.isActive).toBe(false);
    expect(after.endsAt).not.toBeNull();
    expect(after.championId).toBe(live[0].playerId);
    const frozen = await seasonStandings(db, after);
    expect(frozen.map((r) => r.playerId)).toEqual(live.map((r) => r.playerId));
    expect(frozen[0].position).toBe(1);
    expect((await closeSeasonTx(db, seasonId)).ok).toBe(false);

    const list = await listSeasons(db);
    expect(list[0].champion).toBe(live[0].nickname);

    // Partida depois do fim não entra na temporada encerrada.
    await play();
    expect(await seasonStandings(db, after)).toEqual(frozen);

    // Conquistas do campeão.
    const champ = await playerAchievements(db, live[0].playerId);
    const code = Object.fromEntries(champ.map((a) => [a.code, a]));
    expect(code.campeao.count).toBe(1);
    expect(code.podio.count).toBe(1);
    expect(code.estreia.earnedAt).not.toBeNull();
  }, 60_000);

  it("pode adotar as partidas jogadas antes da temporada", async () => {
    await play();
    const open = await openSeasonTx(db, "Temporada 1", true);
    const season = (await getSeason(db, (open as { id: string }).id))!;
    const rows = await seasonStandings(db, season);
    expect(rows.every((r) => r.played === 1)).toBe(true);
    expect(rows.every((r) => r.position === null)).toBe(true); // mínimo 5
  }, 60_000);

  it("valida o nome", async () => {
    expect((await openSeasonTx(db, " a ")).ok).toBe(false);
  });
});
