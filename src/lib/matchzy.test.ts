import { describe, expect, it } from "vitest";
import { matchToken, sameToken } from "./crypto";
import {
  aggregateStats,
  buildMatchConfig,
  loadMatchCommand,
  parseEvent,
  teamFromMatchzy,
} from "./matchzy";

const KEY = "uma-frase-de-teste-com-mais-de-32-caracteres";

describe("matchzy", () => {
  it("token por partida, estável e diferente entre partidas", () => {
    expect(matchToken(5, KEY)).toBe(matchToken(5, KEY));
    expect(matchToken(5, KEY)).not.toBe(matchToken(6, KEY));
    expect(sameToken(matchToken(5, KEY), matchToken(5, KEY))).toBe(true);
    expect(sameToken(matchToken(5, KEY), "x")).toBe(false);
  });

  it("monta a config no formato do MatchZy", () => {
    const cfg = buildMatchConfig({
      serverMatchId: 42,
      teamName: { A: 'Sad"zera;', B: "Fulano" },
      players: {
        A: { "76561190000000001": "Sadzera" },
        B: { "76561190000000002": "Fulano" },
      },
      maps: [
        { slug: "de_dust2", teamAStartSide: "T" },
        { slug: "de_nuke", teamAStartSide: "CT" },
        { slug: "de_ancient", teamAStartSide: null },
      ],
      eventsUrl: "https://site/api/matchzy/events",
      token: "tok",
    });
    expect(cfg).toMatchObject({
      matchid: 42,
      num_maps: 3,
      maplist: ["de_dust2", "de_nuke", "de_ancient"],
      map_sides: ["team1_t", "team1_ct", "knife"],
      skip_veto: true,
      players_per_team: 1,
      team1: {
        name: "Time Sadzera",
        players: { "76561190000000001": "Sadzera" },
      },
      cvars: {
        matchzy_remote_log_header_key: "X-Resenha-Token",
        matchzy_remote_log_header_value: "tok",
        // voz liberada entre todos no intervalo
        sv_auto_full_alltalk_during_warmup_half_end: "1",
        tv_relayvoice: "0",
      },
    });
    expect(loadMatchCommand("https://s/c", "tok")).toBe(
      'matchzy_loadmatch_url "https://s/c" "X-Resenha-Token" "tok"',
    );
  });

  it("lê eventos e ignora os que não usa", () => {
    const round = parseEvent({
      event: "round_end",
      matchid: 42,
      map_number: 0,
      round_number: 3,
      winner: { side: "3", team: "team1" },
      team1: {
        id: "",
        name: "A",
        score: 2,
        players: [
          {
            steamid: "76561190000000001",
            name: "x",
            stats: {
              kills: 3,
              deaths: 1,
              assists: 0,
              damage: 250,
              headshot_kills: 2,
              rounds_played: 3,
              mvp: 1,
              "1k": 1,
            },
          },
        ],
      },
      team2: { id: "", name: "B", score: 1, players: [] },
    });
    expect("known" in round && round.known.event).toBe("round_end");
    expect(parseEvent({ event: "player_death", matchid: 1 })).toEqual({
      ignored: "player_death",
    });
    expect(
      "invalid" in parseEvent({ event: "series_end", matchid: "abc" }),
    ).toBe(true);
    const end = parseEvent({
      event: "series_end",
      matchid: "42",
      winner: { side: "2", team: "team2" },
      team1_series_score: 0,
      team2_series_score: 1,
      time_until_restore: 10,
    });
    expect(
      "known" in end &&
        end.known.event === "series_end" &&
        teamFromMatchzy(end.known.winner.team),
    ).toBe("B");
  });

  it("agrega stats dos mapas", () => {
    expect(
      aggregateStats([
        {
          kills: 20,
          deaths: 10,
          assists: 5,
          damage: 2000,
          headshotKills: 10,
          roundsPlayed: 20,
        },
        {
          kills: 10,
          deaths: 15,
          assists: 2,
          damage: 1000,
          headshotKills: 2,
          roundsPlayed: 20,
        },
      ]),
    ).toEqual({ kills: 30, deaths: 25, assists: 7, adr: 75, hsPct: 40 });
    expect(aggregateStats([]).adr).toBeNull();
  });
});
