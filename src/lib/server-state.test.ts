import { describe, expect, it } from "vitest";
import { parityWinner, pickTurn } from "./draft";
import {
  matchPhase,
  nextSnapshot,
  parseClients,
  parseGet5Status,
  type ServerSnapshot,
} from "./server-state";

// Formato do get5_status do MatchZy 0.8.15 (G5API.cs), com uma linha extra do console.
const get5 = (state: string, matchid = 23, t1side = "ct") =>
  `L 12/16/2026 - log\n${JSON.stringify({
    plugin_version: "0.15.0",
    gamestate: state,
    paused: false,
    loaded_config_file: "",
    matchid,
    map_number: 0,
    team1: { name: "Time A", series_score: 0, current_map_score: 3, connected_clients: -1, ready: false, side: t1side },
    team2: { name: "Time B", series_score: 0, current_map_score: 1, connected_clients: -1, ready: false, side: t1side === "ct" ? "terrorist" : "ct" },
  })}`;
const S1 = "76561199198479660";
const S2 = "76561199473574365";
const statusJson = (ids: string[], bots = 0) =>
  JSON.stringify({
    server: {
      clients: [
        ...ids.map((s, i) => ({ steamid64: s, name: `p${i}`, bot: false })),
        ...Array.from({ length: bots }, (_, i) => ({ steamid64: "0", name: `BOT ${i}`, bot: true })),
      ],
    },
  });
const roster = [
  { playerId: "slayde", steamId: S1 },
  { playerId: "sadzera", steamId: S2 },
  { playerId: "teste01", steamId: null },
];
const at = (s: number) => new Date(Date.UTC(2026, 11, 16, 2, 35, s));
function step(prev: ServerSnapshot | null, ids: string[] | null, t: number, state = "warmup", matchid = 23) {
  return nextSnapshot(
    prev,
    roster,
    { get5: parseGet5Status(get5(state, matchid)), clients: ids ? parseClients(statusJson(ids, 2)) : null },
    at(t),
    23,
  );
}

describe("leitura do servidor", () => {
  it("get5_status: estado, matchid, lado e placar", () => {
    const g = parseGet5Status(get5("live"))!;
    expect(g).toMatchObject({ gamestate: "live", matchId: 23, team1: { side: "ct", score: 3 }, team2: { side: "t", score: 1 } });
    expect(parseGet5Status("Unknown command \"get5_status\"")).toBeNull();
  });

  it("status_json: só SteamID64 de gente; bots e GOTV não contam", () => {
    const c = parseClients(
      JSON.stringify({ server: { clients: [{ steamid64: S1, bot: false }, { steamid64: "0", bot: true }, { steamid64: "90", hltv: true }] } }),
    )!;
    expect(c).toEqual({ steamIds: [S1], bots: 1 });
  });

  it("status em texto com [U:1:N] também serve; sem nada, é 'não sei' (null)", () => {
    // 76561199198479660 − 76561197960265728 = 1238213932
    expect(parseClients(`# 2 1 "Slayde" [U:1:1238213932] 00:20 30 0 active`)!.steamIds).toEqual([S1]);
    expect(parseClients("hostname: Resenha\nmap: de_mirage")).toBeNull();
  });
});

describe("presença (cenário do Slayde)", () => {
  it("entra, some numa leitura só (troca de mapa) e NÃO vira desconectado", () => {
    const a = step(null, [S1, S2], 0);
    expect(a.snapshot.presence.slayde.state).toBe("connected");
    expect(a.events.map((e) => e.kind)).toEqual(expect.arrayContaining(["player_connected", "all_connected", "warmup"]));
    const b = step(a.snapshot, [S2], 10);
    expect(b.snapshot.presence.slayde.state).toBe("connected");
    expect(b.events).toHaveLength(0);
    const c = step(b.snapshot, [S1, S2], 20);
    expect(c.snapshot.presence.slayde.state).toBe("connected");
    expect(c.events).toHaveLength(0);
  });

  it("desconexão real (2 leituras sem ele) e reconexão", () => {
    let s = step(null, [S1, S2], 0).snapshot;
    s = step(s, [S2], 10).snapshot;
    const off = step(s, [S2], 20);
    expect(off.snapshot.presence.slayde.state).toBe("disconnected");
    expect(off.events).toEqual([expect.objectContaining({ kind: "player_disconnected", playerId: "slayde" })]);
    const back = step(off.snapshot, [S1, S2], 30);
    expect(back.snapshot.presence.slayde).toMatchObject({ state: "connected", connects: 2 });
    expect(back.events.map((e) => e.kind)).toContain("player_reconnected");
  });

  it("servidor sem lista de clientes: mantém o último estado, não inventa desconexão", () => {
    const s = step(null, [S1, S2], 0).snapshot;
    const r = step(s, null, 10);
    expect(r.snapshot.presence.slayde.state).toBe("connected");
    expect(r.snapshot.clientsKnown).toBe(false);
    expect(r.events).toHaveLength(0);
  });

  it("bots e jogador de teste não contam; estranhos são contados à parte", () => {
    const r = step(null, [S1, S2, "76561190000000000"], 0);
    expect(r.snapshot.bots).toBe(2);
    expect(r.snapshot.strangers).toBe(1);
    expect(r.snapshot.presence.teste01.state).toBe("waiting");
  });

  it("estado de OUTRA partida no servidor não gera eventos desta", () => {
    const r = step(null, [S2], 0, "live", 22);
    expect(r.events.map((e) => e.kind)).not.toContain("live");
  });

  it("troca de lados vira evento uma vez", () => {
    const a = nextSnapshot(null, roster, { get5: parseGet5Status(get5("live", 23, "ct")), clients: null }, at(0), 23);
    const b = nextSnapshot(a.snapshot, roster, { get5: parseGet5Status(get5("live", 23, "t")), clients: null }, at(10), 23);
    expect(b.events.map((e) => e.kind)).toEqual(["sides_switched"]);
  });
});

describe("fase da partida", () => {
  const base = { lobbyStatus: "live", released: true, winner: null, wentLive: false, ended: false, serverMatchId: 23, realPlayers: 2 };
  it("não diz 'em andamento' antes do servidor confirmar", () => {
    const s = step(null, [S1, S2], 0).snapshot;
    expect(matchPhase({ ...base, snapshot: s })).toBe("awaiting_ready");
    expect(matchPhase({ ...base, snapshot: step(null, [S1], 0).snapshot })).toBe("warmup");
    expect(matchPhase({ ...base, snapshot: null })).toBe("released");
    expect(matchPhase({ ...base, snapshot: step(null, [S1, S2], 0, "live", 22).snapshot })).toBe("awaiting_ready");
  });
  it("going_live/round confirmados, encerrada e resultado", () => {
    expect(matchPhase({ ...base, wentLive: true, snapshot: null })).toBe("live");
    expect(matchPhase({ ...base, snapshot: step(null, [S1, S2], 0, "knife").snapshot })).toBe("knife");
    expect(matchPhase({ ...base, ended: true, snapshot: null })).toBe("pending_result");
    expect(matchPhase({ ...base, lobbyStatus: "finished", winner: "A", snapshot: null })).toBe("confirmed");
    expect(matchPhase({ ...base, released: false, snapshot: null })).toBe("preparing");
  });
});

describe("par ou ímpar e vez do draft", () => {
  it("todas as 25 combinações de 1 a 5", () => {
    for (let a = 1; a <= 5; a++)
      for (let b = 1; b <= 5; b++) {
        const even = (a + b) % 2 === 0;
        expect(parityWinner(a, b, "A")).toBe(even ? "A" : "B");
        expect(parityWinner(a, b, "B")).toBe(even ? "B" : "A");
      }
  });
  it("alterna começando pelo vencedor", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((n) => pickTurn("B", n)).join("")).toBe("BABABABA");
  });
});
