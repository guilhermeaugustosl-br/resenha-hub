import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { checkInAll } from "@/test/checkin";
import { submitParityTx } from "./draft-db";
import { faixaDoMix } from "./faixa-db";
import { checkInTx, joinLobbyTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { drawMapsTx } from "./veto-db";

let db: AnyDb;
let ids: string[];
let lobbyId: string;
const lobby = (v: Partial<typeof schema.lobbies.$inferInsert>) => db.update(schema.lobbies).set(v).where(eq(schema.lobbies.id, lobbyId));
const match = async () => (await db.select().from(schema.matches).where(eq(schema.matches.lobbyId, lobbyId)))[0];

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  ids = [];
  for (let i = 0; i < 12; i++) {
    const [p] = await db.insert(schema.players).values({ nickname: `j${i}` }).returning({ id: schema.players.id });
    ids.push(p.id);
  }
  const [l] = await db.insert(schema.lobbies).values({ createdBy: ids[0] }).returning({ id: schema.lobbies.id });
  lobbyId = l.id;
}, 30_000);

describe("faixaDoMix (PGlite)", () => {
  it("segue a pessoa da vaga ao resultado, e só quem está no lobby", async () => {
    expect(await faixaDoMix(db, ids[0])).toBeNull();
    for (const p of ids.slice(0, 7)) await joinLobbyTx(db, lobbyId, p);
    expect(await faixaDoMix(db, ids[0])).toMatchObject({ etapa: "vagas", titulo: "7 de 10 jogadores" });
    expect(await faixaDoMix(db, ids[11])).toBeNull();

    for (const p of ids.slice(7)) await joinLobbyTx(db, lobbyId, p); // dois na fila
    expect(await faixaDoMix(db, ids[0])).toMatchObject({ etapa: "checkin", confirmar: true, prazo: expect.any(String) });
    expect(await faixaDoMix(db, ids[11])).toMatchObject({ titulo: "Você é o 2º da fila" });
    await checkInTx(db, lobbyId, ids[0]);
    expect(await faixaDoMix(db, ids[0])).toMatchObject({ etapa: "pronto", rotulo: "Seu mix, 1 de 10 prontos" });

    await checkInAll(db, lobbyId);
    await startBalancingTx(db, lobbyId, () => 0, new Date(), [ids[1], ids[2]], "draft");
    expect(await faixaDoMix(db, ids[1])).toMatchObject({ titulo: "Escolha seu número" });
    expect(await faixaDoMix(db, ids[11])).toBeNull(); // ficou na fila: não joga esta
    await submitParityTx(db, lobbyId, ids[1], 2);
    await submitParityTx(db, lobbyId, ids[2], 2); // par: escolhe o time A
    expect(await faixaDoMix(db, ids[1])).toMatchObject({ titulo: "Sua vez de escolher" });
    expect(await faixaDoMix(db, ids[2])).toMatchObject({ titulo: "Vez de j1" });
  });

  it("veto, placar ao vivo e resultado", async () => {
    for (const p of ids.slice(0, 10)) await joinLobbyTx(db, lobbyId, p);
    await checkInAll(db, lobbyId);
    await startBalancingTx(db, lobbyId, () => 0, new Date(), [ids[1], ids[2]]);
    expect(await faixaDoMix(db, ids[0])).toMatchObject({ etapa: "times" });
    await confirmTeamsTx(db, lobbyId);
    const m = await match();
    const [vez, outro] = m.vetoStarts === "A" ? [m.captainA!, m.captainB!] : [m.captainB!, m.captainA!];
    expect(await faixaDoMix(db, vez)).toMatchObject({ etapa: "veto", titulo: "Sua vez" });
    expect((await faixaDoMix(db, outro))?.titulo).toMatch(/^Vez de j[12]$/);

    await drawMapsTx(db, lobbyId, () => 0);
    expect(await faixaDoMix(db, ids[0])).toMatchObject({ etapa: "jogo", href: `/lobbies/${lobbyId}` });
    const set = (v: Partial<typeof schema.matches.$inferInsert>) => db.update(schema.matches).set(v).where(eq(schema.matches.id, m.id));
    await set({ releasedAt: new Date(), liveScoreA: 8, liveScoreB: 5 });
    expect(await faixaDoMix(db, m.captainB!)).toMatchObject({ titulo: "5 a 8", href: `/partidas/${m.id}` });

    await db.update(schema.matchMaps).set({ scoreA: 13, scoreB: 9 }).where(eq(schema.matchMaps.matchId, m.id));
    await set({ winner: "A", finishedAt: new Date() });
    await lobby({ status: "finished" });
    expect(await faixaDoMix(db, m.captainA!)).toMatchObject({ etapa: "fim", titulo: "Vitória 13 a 9" });
    expect(await faixaDoMix(db, m.captainA!, new Date(Date.now() + 11 * 60_000))).toBeNull();
  });

  it("com horário: aparece 3 h antes e conta até o check-in abrir", async () => {
    for (const p of ids.slice(0, 10)) await joinLobbyTx(db, lobbyId, p);
    const daqui = (min: number) => new Date(Date.now() + min * 60_000);
    await lobby({ scheduledAt: daqui(200) });
    expect(await faixaDoMix(db, ids[0])).toBeNull();
    const at = daqui(60);
    await lobby({ scheduledAt: at });
    expect(await faixaDoMix(db, ids[0])).toMatchObject({ etapa: "lotado", prazo: new Date(at.getTime() - 15 * 60_000).toISOString() });
  });
});
