import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { checkInAll } from "@/test/checkin";
import { ARRIVAL } from "./arrival";
import { fillCompleteTx, requestCompleteTx, substitutionsOf } from "./complete-db";
import { joinLobbyTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { pollServer, releaseMatchTx, timelineFor } from "./match-flow-db";
import { drawMapsTx } from "./veto-db";

let db: AnyDb;
let players: { id: string; steamId64: string; nickname: string }[];
let extra: { id: string; nickname: string; steamId64: string | null; isTest: boolean };

async function released() {
  const [s] = await db
    .insert(schema.gameServers)
    .values({ name: "Resenha", host: "1.2.3.4", port: 27015 })
    .returning({ id: schema.gameServers.id });
  const [l] = await db
    .insert(schema.lobbies)
    .values({ createdBy: players[0].id, serverId: s.id })
    .returning({ id: schema.lobbies.id });
  for (const p of players) await joinLobbyTx(db, l.id, p.id);
  await checkInAll(db, l.id);
  await startBalancingTx(db, l.id, () => 0);
  await confirmTeamsTx(db, l.id);
  await drawMapsTx(db, l.id, () => 0);
  const t0 = new Date("2026-12-23T22:00:00Z");
  await releaseMatchTx(db, l.id, players[0].id, t0);
  const [m] = await db.select().from(schema.matches).where(eq(schema.matches.lobbyId, l.id));
  return { lobbyId: l.id, match: m, t0 };
}

/** Servidor falso: só os `inside` estão conectados; guarda os comandos recebidos. */
function server(serverMatchId: number, inside: () => string[], sent: string[]) {
  return async (cmds: string[]) => {
    sent.push(...cmds);
    if (cmds[0] === "get5_status")
      return [
        JSON.stringify({ gamestate: "warmup", matchid: serverMatchId }),
        JSON.stringify({ server: { clients: inside().map((s) => ({ steamid64: s, bot: false })) } }),
      ];
    return cmds.map((c) => (c.startsWith("matchzy_addplayer") ? "Player added to team1 successfully!" : "ok"));
  };
}

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  players = [];
  for (let i = 0; i < 10; i++) {
    const [p] = await db
      .insert(schema.players)
      .values({ nickname: `j${i}`, steamId64: `765611990000000${10 + i}` })
      .returning();
    players.push({ id: p.id, steamId64: p.steamId64!, nickname: p.nickname });
  }
  const [x] = await db.insert(schema.players).values({ nickname: "reserva", steamId64: "76561199000000099" }).returning();
  extra = { id: x.id, nickname: x.nickname, steamId64: x.steamId64, isTest: false };
}, 30_000);

describe("tempo de entrada e complete (PGlite)", () => {
  it("5 min: falta para quem não entrou e o site manda começar; 10 min: sai da partida", async () => {
    const { match, t0 } = await released();
    const absent = players[9];
    const sent: string[] = [];
    const run = server(match.serverMatchId, () => players.slice(0, 9).map((p) => p.steamId64), sent);

    await pollServer(db, match.id, run, new Date(t0.getTime() + 60_000));
    await pollServer(db, match.id, run, new Date(t0.getTime() + 70_000));
    // Aviso do tempo no chat do jogo: uma vez por minuto, não a cada leitura.
    expect(sent.filter((c) => c.startsWith("say [Resenha] Aquecimento: a partida começa sozinha em 4 min"))).toHaveLength(1);
    await pollServer(db, match.id, run, new Date(t0.getTime() + ARRIVAL.warmupMs));
    await pollServer(db, match.id, run, new Date(t0.getTime() + ARRIVAL.warmupMs + 10_000));
    const faltas = await db.select().from(schema.penalties);
    expect(faltas.map((f) => [f.playerId, f.reason])).toEqual([[absent.id, "no_show"]]);
    expect(sent.filter((c) => c === "css_start")).toHaveLength(1);

    await pollServer(db, match.id, run, new Date(t0.getTime() + ARRIVAL.kickMs));
    expect(sent).toContain(`matchzy_removeplayer ${absent.steamId64}`);
    const roster = await db.select().from(schema.matchPlayers).where(eq(schema.matchPlayers.matchId, match.id));
    expect(roster).toHaveLength(9);
    const subs = await substitutionsOf(db, match.id);
    expect(subs).toMatchObject([{ outPlayerId: absent.id, requestedAt: null }]);
    const kinds = (await timelineFor(db, match.id)).map((e) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(["player_late", "auto_start", "player_kicked"]));
  });

  it("complete antes dos 10 min: quem não veio sai na hora e o reserva entra no time", async () => {
    const { match } = await released();
    const [m] = await db.select().from(schema.matches).where(eq(schema.matches.id, match.id));
    const absent = players[9];
    const [mp] = await db
      .select()
      .from(schema.matchPlayers)
      .where(and(eq(schema.matchPlayers.matchId, match.id), eq(schema.matchPlayers.playerId, absent.id)));
    const captain = { id: m.captainA!, role: "member" as const };
    const someone = players.find((p) => p.id !== m.captainA && p.id !== m.captainB)!;

    expect(await requestCompleteTx(db, match.id, absent.id, { id: someone.id, role: "member" })).toMatchObject({ ok: false });
    expect(await requestCompleteTx(db, match.id, absent.id, captain)).toEqual({ ok: true });
    const [s] = await substitutionsOf(db, match.id);

    const sent: string[] = [];
    const run = async (cmds: string[]) => (sent.push(...cmds), cmds.map(() => "added successfully"));
    // Quem já está na partida não completa.
    expect(await fillCompleteTx(db, s.id, { ...players[1], isTest: false }, run)).toMatchObject({ ok: false });
    const r = await fillCompleteTx(db, s.id, extra, run);
    expect(r).toMatchObject({ ok: true });
    expect(sent).toEqual([
      `matchzy_addplayer ${extra.steamId64} ${mp.team === "A" ? "team1" : "team2"} "reserva"`,
      `matchzy_removeplayer ${absent.steamId64}`,
    ]);
    const roster = await db.select().from(schema.matchPlayers).where(eq(schema.matchPlayers.matchId, match.id));
    expect(roster.find((p) => p.playerId === extra.id)?.team).toBe(mp.team);
    expect(roster.some((p) => p.playerId === absent.id)).toBe(false);
    // Segundo clique (outra pessoa) não entra.
    const [y] = await db.insert(schema.players).values({ nickname: "outro", steamId64: "76561199000000098" }).returning();
    expect(await fillCompleteTx(db, s.id, { ...y, isTest: false }, run)).toMatchObject({ ok: false });
  });

  it("intervalo: o servidor recusa e nada muda no site", async () => {
    const { match } = await released();
    const [m] = await db.select().from(schema.matches).where(eq(schema.matches.id, match.id));
    await requestCompleteTx(db, match.id, players[9].id, { id: m.captainB!, role: "member" });
    const [s] = await substitutionsOf(db, match.id);
    const run = async () => ["Cannot add players during halftime. Please wait until the next round starts."];
    expect(await fillCompleteTx(db, s.id, extra, run)).toMatchObject({ ok: false });
    const roster = await db.select().from(schema.matchPlayers).where(eq(schema.matchPlayers.matchId, match.id));
    expect(roster).toHaveLength(10);
  });
});

describe(".complete no chat do jogo (PGlite)", () => {
  async function liveWith(absentIdx: number) {
    const r = await released();
    const live = JSON.stringify({ gamestate: "live", matchid: r.match.serverMatchId });
    const inside = players.filter((_, i) => i !== absentIdx).map((p) => ({ steamid64: p.steamId64, bot: false }));
    const sent: string[] = [];
    let extraInside = false;
    const run = async (cmds: string[]) => {
      sent.push(...cmds);
      if (cmds[0] === "get5_status")
        return [
          live,
          JSON.stringify({
            server: { clients: [...inside, ...(extraInside ? [{ steamid64: extra.steamId64, bot: false }] : [])] },
          }),
        ];
      return cmds.map(() => "added successfully");
    };
    await pollServer(db, r.match.id, run, new Date(r.t0.getTime() + 30_000));
    const [m] = await db.select().from(schema.matches).where(eq(schema.matches.id, r.match.id));
    return { ...r, m, run, sent, letExtraIn: () => (extraInside = true) };
  }

  it("capitão digita .complete: abre a vaga de quem está fora, pausa e despausa quando o substituto entra", async () => {
    const { completeFromChat } = await import("./complete-db");
    const absent = players[9];
    const s = await liveWith(9);
    const [mp] = await db
      .select()
      .from(schema.matchPlayers)
      .where(and(eq(schema.matchPlayers.matchId, s.m.id), eq(schema.matchPlayers.playerId, absent.id)));
    const capId = mp.team === "A" ? s.m.captainA! : s.m.captainB!;
    const cap = players.find((p) => p.id === capId)!;
    // Quem não é capitão não pede.
    const notCap = players.find((p) => p.id !== s.m.captainA && p.id !== s.m.captainB && p.id !== absent.id)!;
    expect(await completeFromChat(db, s.m.serverMatchId, notCap.steamId64, s.run)).toMatch(/capitães/);

    const t = (sec: number) => new Date(s.t0.getTime() + sec * 1000);
    expect(await completeFromChat(db, s.m.serverMatchId, cap.steamId64, s.run, t(40))).toMatch(/Vaga aberta/);
    expect(s.sent).toContain("css_forcepause");
    const [sub] = await substitutionsOf(db, s.m.id);
    expect(sub).toMatchObject({ outPlayerId: absent.id, team: mp.team });
    expect(sub.requestedAt).not.toBeNull();

    expect((await fillCompleteTx(db, sub.id, extra, s.run, t(45))).ok).toBe(true);
    await pollServer(db, s.m.id, s.run, new Date(s.t0.getTime() + 60_000));
    expect(s.sent).not.toContain("css_forceunpause");
    s.letExtraIn();
    await pollServer(db, s.m.id, s.run, new Date(s.t0.getTime() + 90_000));
    expect(s.sent.filter((c) => c === "css_forceunpause")).toHaveLength(1);
  });

  it("ninguém veio: os dois times dão .unpause e a partida segue", async () => {
    const { completeFromChat, unpauseFromChat } = await import("./complete-db");
    const s = await liveWith(9);
    const [mp] = await db
      .select()
      .from(schema.matchPlayers)
      .where(and(eq(schema.matchPlayers.matchId, s.m.id), eq(schema.matchPlayers.playerId, players[9].id)));
    const capId = mp.team === "A" ? s.m.captainA! : s.m.captainB!;
    await completeFromChat(db, s.m.serverMatchId, players.find((p) => p.id === capId)!.steamId64, s.run);
    const team = async (t: "A" | "B") => {
      const [row] = await db
        .select()
        .from(schema.matchPlayers)
        .where(and(eq(schema.matchPlayers.matchId, s.m.id), eq(schema.matchPlayers.team, t)));
      return players.find((p) => p.id === row.playerId)!;
    };
    expect(await unpauseFromChat(db, s.m.serverMatchId, (await team("A")).steamId64, s.run)).toBe("voto");
    expect(await unpauseFromChat(db, s.m.serverMatchId, (await team("A")).steamId64, s.run)).toBe("voto");
    expect(s.sent).not.toContain("css_forceunpause");
    expect(await unpauseFromChat(db, s.m.serverMatchId, (await team("B")).steamId64, s.run)).toBe("despausado");
    expect(s.sent.filter((c) => c === "css_forceunpause")).toHaveLength(1);
    // Sem pausa aberta, .unpause não faz nada.
    expect(await unpauseFromChat(db, s.m.serverMatchId, (await team("B")).steamId64, s.run)).toBeNull();
  });
});
