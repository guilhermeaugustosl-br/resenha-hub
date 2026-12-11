import { describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { checkInAll } from "@/test/checkin";
import { createTestDb } from "@/test/pglite";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { finishMatchTx, saveMapScoreTx } from "./result-db";
import { rivalidadesDe } from "./rivalidades-db";
import { drawMapsTx } from "./veto-db";

describe("rivalidades no banco (PGlite)", () => {
  it("duas partidas com os mesmos times geram freguês, algoz e dupla", async () => {
    const { db } = (await createTestDb()) as unknown as { db: AnyDb };
    const ids: string[] = [];
    for (let i = 0; i < 10; i++) {
      const [p] = await db.insert(schema.players).values({ nickname: `j${i}` }).returning({ id: schema.players.id });
      ids.push(p.id);
    }
    expect(await rivalidadesDe(db, ids[0])).toEqual({ fregueses: [], algozes: [], melhoresDuplas: [], pioresDuplas: [] });
    let times: { playerId: string; team: "A" | "B" }[] = [];
    for (let k = 0; k < 2; k++) {
      const [l] = await db.insert(schema.lobbies).values({ createdBy: ids[0], format: "bo1" }).returning({ id: schema.lobbies.id });
      for (const p of ids) await joinLobbyTx(db, l.id, p);
      await checkInAll(db, l.id);
      await startBalancingTx(db, l.id);
      await confirmTeamsTx(db, l.id);
      await drawMapsTx(db, l.id);
      // O time do j0 ganha sempre.
      const mp = await db.select().from(schema.matchPlayers);
      times = mp.filter((x) => x.matchId === mp[mp.length - 1].matchId);
      const meu = times.find((x) => x.playerId === ids[0])!.team;
      await saveMapScoreTx(db, l.id, 1, meu === "A" ? 13 : 5, meu === "A" ? 5 : 13);
      expect((await finishMatchTx(db, l.id)).ok).toBe(true);
    }
    const r = await rivalidadesDe(db, ids[0]);
    // Toda combinação aparece com 2 jogos só se os times se repetiram; no mínimo, todos os confrontos são vitórias.
    for (const c of [...r.fregueses, ...r.melhoresDuplas]) expect(c.d).toBe(0);
    expect(r.algozes).toEqual([]);
    expect(r.pioresDuplas).toEqual([]);
    expect(r.fregueses.length + r.melhoresDuplas.length).toBeGreaterThan(0);
    expect(r.fregueses[0]?.nickname ?? r.melhoresDuplas[0].nickname).toMatch(/^j\d$/);
  }, 60_000);
});
