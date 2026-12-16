import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { checkInAll } from "@/test/checkin";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { pollServer, releaseMatchTx, timelineFor, timelineFromMatchzy } from "./match-flow-db";
import { parseEvent } from "./matchzy";
import type { ServerSnapshot } from "./server-state";
import { drawMapsTx } from "./veto-db";

let db: AnyDb;
let serverId: string;
let players: string[];

async function liveLobby(withServer = true) {
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: players[0], serverId: withServer ? serverId : null })
    .returning({ id: schema.lobbies.id });
  for (const p of players) await joinLobbyTx(db, l.id, p);
  await checkInAll(db, l.id);
  await startBalancingTx(db, l.id, () => 0);
  await confirmTeamsTx(db, l.id);
  await drawMapsTx(db, l.id, () => 0);
  const [m] = await db.select().from(schema.matches).where(eq(schema.matches.lobbyId, l.id));
  return { lobbyId: l.id, match: m };
}

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  players = [];
  for (let i = 0; i < 10; i++) {
    const [p] = await db
      .insert(schema.players)
      .values({ nickname: `j${i}`, steamId64: `765611990000000${10 + i}` })
      .returning({ id: schema.players.id });
    players.push(p.id);
  }
  const [s] = await db
    .insert(schema.gameServers)
    .values({ name: "Resenha", host: "1.2.3.4", port: 27015 })
    .returning({ id: schema.gameServers.id });
  serverId = s.id;
}, 30_000);

describe("Partida liberada (PGlite)", () => {
  it("libera uma vez só, mesmo com dois cliques ao mesmo tempo", async () => {
    const { lobbyId, match } = await liveLobby();
    const [a, b] = await Promise.all([
      releaseMatchTx(db, lobbyId, players[0]),
      releaseMatchTx(db, lobbyId, players[0]),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect([a, b].filter((r) => r.ok && !r.already)).toHaveLength(1);
    const again = await releaseMatchTx(db, lobbyId, players[0]);
    expect(again).toMatchObject({ ok: true, already: true, matchId: match.id });
    expect(await db.select().from(schema.matches)).toHaveLength(1);
    const audits = await db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "match.server_released"));
    expect(audits).toHaveLength(1);
    expect((await timelineFor(db, match.id)).map((e) => e.kind)).toEqual(["released"]);
  });

  it("servidor ocupado por outra partida liberada: recusa (causa do 'expulso')", async () => {
    const first = await liveLobby();
    expect((await releaseMatchTx(db, first.lobbyId, players[0])).ok).toBe(true);
    // Mesmos jogadores num 2º lobby (teste): o servidor ainda tem a 1ª partida.
    await db.update(schema.lobbyPlayers).set({ waitlist: false });
    const second = await liveLobby();
    const r = await releaseMatchTx(db, second.lobbyId, players[0]);
    expect(r).toMatchObject({ ok: false });
    // Lobby anterior cancelado/encerrado: libera.
    await db.update(schema.matches).set({ finishedAt: new Date() }).where(eq(schema.matches.id, first.match.id));
    expect((await releaseMatchTx(db, second.lobbyId, players[0])).ok).toBe(true);
  });

  it("sem servidor ou fora de jogo não libera", async () => {
    const { lobbyId } = await liveLobby(false);
    expect((await releaseMatchTx(db, lobbyId, players[0])).ok).toBe(false);
  });
});

describe("leitura do servidor e linha do tempo (PGlite)", () => {
  it("lê no máximo a cada 8 s por partida e grava conexões reais", async () => {
    const { lobbyId, match } = await liveLobby();
    await releaseMatchTx(db, lobbyId, players[0]);
    const roster = await db.select().from(schema.players);
    let calls = 0;
    const run = async () => {
      calls++;
      return [
        JSON.stringify({ gamestate: "warmup", matchid: match.serverMatchId, team1: { side: "ct" }, team2: { side: "t" } }),
        JSON.stringify({ server: { clients: [{ steamid64: roster[0].steamId64, bot: false }, { steamid64: "0", bot: true }] } }),
      ];
    };
    const t0 = new Date("2026-12-16T22:05:00Z");
    expect(await pollServer(db, match.id, run, t0)).toBe(true);
    // Outros 9 jogadores abrindo a página no mesmo segundo: nenhuma conexão RCON a mais.
    expect(await pollServer(db, match.id, run, new Date(t0.getTime() + 3_000))).toBe(false);
    expect(calls).toBe(1);
    const [m] = await db.select().from(schema.matches).where(eq(schema.matches.id, match.id));
    const snap = m.serverState as ServerSnapshot;
    expect(snap.presence[roster[0].id].state).toBe("connected");
    expect(snap.bots).toBe(1);
    const kinds = (await timelineFor(db, match.id)).map((e) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(["released", "player_connected", "warmup"]));
  });

  it("senha recusada: para de consultar por 10 minutos", async () => {
    const { lobbyId, match } = await liveLobby();
    await releaseMatchTx(db, lobbyId, players[0]);
    let calls = 0;
    const refused = async () => {
      calls++;
      throw new Error("Senha RCON recusada pelo servidor.");
    };
    const t0 = new Date("2026-12-16T22:05:00Z");
    await pollServer(db, match.id, refused, t0, "Senha RCON recusada");
    await pollServer(db, match.id, refused, new Date(t0.getTime() + 60_000), "Senha RCON recusada");
    expect(calls).toBe(1);
  });

  it("eventos do MatchZy repetidos ou fora de ordem não duplicam a linha do tempo", async () => {
    const { match } = await liveLobby();
    const id = match.serverMatchId;
    const round = (n: number, a: number, b: number) => ({
      event: "round_end",
      matchid: id,
      map_number: 0,
      round_number: n,
      team1: { score: a, players: [] },
      team2: { score: b, players: [] },
    });
    const send = async (body: Record<string, unknown>) => {
      const p = parseEvent(body);
      await timelineFromMatchzy(db, match.id, body, "known" in p ? p.known : null);
    };
    await send({ event: "going_live", matchid: id, map_number: 0 });
    await send(round(2, 2, 0));
    await send(round(1, 1, 0)); // atrasado
    await send(round(2, 2, 0)); // repetido
    await send({ event: "going_live", matchid: id, map_number: 0 });
    const lines = await timelineFor(db, match.id);
    expect(lines.map((e) => e.kind)).toEqual(["going_live", "round_end", "round_end"]);
  });
});
