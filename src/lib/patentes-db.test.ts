import { describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { checkInAll } from "@/test/checkin";
import { createTestDb } from "@/test/pglite";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { patenteDe, patentes } from "./patentes-db";
import { finishMatchTx, saveMapScoreTx } from "./result-db";
import { drawMapsTx } from "./veto-db";

describe("patentes no banco (PGlite)", () => {
  it("quem jogou uma partida está calibrando 1/5", async () => {
    const { db } = (await createTestDb()) as unknown as { db: AnyDb };
    const ids: string[] = [];
    for (let i = 0; i < 11; i++) {
      const [p] = await db
        .insert(schema.players)
        .values({ nickname: `j${i}` })
        .returning({ id: schema.players.id });
      ids.push(p.id);
    }
    const [l] = await db
      .insert(schema.lobbies)
      .values({ createdBy: ids[0], format: "bo1" })
      .returning({ id: schema.lobbies.id });
    for (const p of ids.slice(0, 10)) await joinLobbyTx(db, l.id, p);
    await checkInAll(db, l.id);
    await startBalancingTx(db, l.id);
    await confirmTeamsTx(db, l.id);
    await drawMapsTx(db, l.id);
    expect(await patentes(db)).toEqual([]); // sem partida encerrada
    await saveMapScoreTx(db, l.id, 1, 13, 5);
    expect((await finishMatchTx(db, l.id)).ok).toBe(true);

    const rows = await patentes(db);
    expect(rows).toHaveLength(10);
    expect(rows.map((r) => r.posicao)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const r of rows)
      expect(r.patente).toEqual({ kind: "calibrando", jogadas: 1, faltam: 4 });
    // quem não jogou também aparece como calibrando 0/5
    expect(await patenteDe(db, ids[10])).toEqual({
      kind: "calibrando",
      jogadas: 0,
      faltam: 5,
    });
  }, 30_000);
});
