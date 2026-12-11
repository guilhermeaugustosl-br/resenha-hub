import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { checkInAll } from "@/test/checkin";
import { createTestDb } from "@/test/pglite";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { raioXMapas } from "./mapas-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { finishMatchTx, saveMapScoreTx } from "./result-db";
import { drawMapsTx } from "./veto-db";

async function partida(db: AnyDb, ids: string[]) {
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: ids[0], format: "bo1" })
    .returning({ id: schema.lobbies.id });
  for (const p of ids) await joinLobbyTx(db, l.id, p);
  await checkInAll(db, l.id);
  await startBalancingTx(db, l.id);
  await confirmTeamsTx(db, l.id);
  await drawMapsTx(db, l.id);
  await saveMapScoreTx(db, l.id, 1, 13, 9);
  expect((await finishMatchTx(db, l.id)).ok).toBe(true);
}

describe("raio-x dos mapas no banco (PGlite)", () => {
  it("conta o mapa jogado e ignora partida com jogador de teste", async () => {
    const { db } = (await createTestDb()) as unknown as { db: AnyDb };
    const ids: string[] = [];
    for (let i = 0; i < 10; i++) {
      const [p] = await db
        .insert(schema.players)
        .values({ nickname: `j${i}` })
        .returning({ id: schema.players.id });
      ids.push(p.id);
    }
    expect((await raioXMapas(db, ids[0])).every((m) => m.jogados === 0)).toBe(true);

    await partida(db, ids);
    let mapas = await raioXMapas(db, ids[0]);
    const jogado = mapas.filter((m) => m.jogados > 0);
    expect(jogado).toHaveLength(1);
    expect(jogado[0]).toMatchObject({ mediaRounds: 22, maisApertado: "13 x 9" });
    expect(mapas[0].jogados).toBe(1); // mais jogado primeiro
    const meu = jogado[0].meu!;
    expect(meu.v + meu.d).toBe(1);

    // Com um jogador de teste, a partida não entra.
    await db.update(schema.players).set({ isTest: true }).where(eq(schema.players.id, ids[9]));
    await partida(db, ids);
    mapas = await raioXMapas(db, ids[0]);
    expect(mapas.reduce((s, m) => s + m.jogados, 0)).toBe(0);
  }, 60_000);
});
