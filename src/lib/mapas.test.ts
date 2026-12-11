import { describe, expect, it } from "vitest";
import { meuRecord, raioX, type MapaJogado, type StatLinha } from "./mapas";

const j = (o: Partial<MapaJogado>): MapaJogado => ({
  mapId: "mirage",
  matchId: "m1",
  scoreA: 13,
  scoreB: 7,
  teamAStartSide: "CT",
  pickedBy: null,
  ...o,
});

const s = (o: Partial<StatLinha>): StatLinha => ({
  mapId: "mirage",
  playerId: "p1",
  nickname: "P1",
  kills: 20,
  deaths: 10,
  assists: 3,
  damage: 2000,
  headshotKills: 8,
  roundsPlayed: 20,
  ...o,
});

describe("raio-x dos mapas", () => {
  it("mapa nunca jogado", () => {
    const r = raioX("nuke", [], [{ mapId: "nuke", kind: "ban" }], []);
    expect(r).toMatchObject({
      jogados: 0,
      mediaRounds: null,
      vitoriaComecouCT: null,
      bans: 1,
      picks: 0,
      destaques: [],
    });
  });

  it("conta rounds, placares, lado e pick", () => {
    const jogos = [
      j({ scoreA: 13, scoreB: 11, teamAStartSide: "CT", pickedBy: "A" }), // CT venceu, quem escolheu venceu
      j({ matchId: "m2", scoreA: 4, scoreB: 13, teamAStartSide: "CT", pickedBy: "A" }), // T venceu, quem escolheu perdeu
      j({ matchId: "m3", mapId: "inferno" }),
    ];
    const r = raioX("mirage", jogos, [{ mapId: "mirage", kind: "pick" }], []);
    expect(r.jogados).toBe(2);
    expect(r.mediaRounds).toBe(20.5);
    expect(r.maisApertado).toBe("13 x 11");
    expect(r.maisLargo).toBe("13 x 4");
    expect(r.vitoriaComecouCT).toBe(50);
    expect(r.vitoriaQuemEscolheu).toBe(50);
    expect(r.picks).toBe(1);
  });

  it("destaques exigem 2 mapas e ordenam por K/D", () => {
    const stats = [
      s({}),
      s({}),
      s({ playerId: "p2", nickname: "P2", kills: 30, deaths: 10 }),
      s({ playerId: "p2", nickname: "P2", kills: 30, deaths: 10 }),
      s({ playerId: "p3", nickname: "P3", kills: 50, deaths: 1 }), // só 1 mapa
    ];
    const r = raioX("mirage", [], [], stats);
    expect(r.destaques.map((d) => d.nickname)).toEqual(["P2", "P1"]);
    expect(r.destaques[0]).toMatchObject({ mapas: 2, kd: 3, adr: 100 });
  });

  it("record pessoal por mapa", () => {
    const rec = meuRecord([
      { ...j({}), meuTime: "A" },
      { ...j({ scoreA: 2 }), meuTime: "A" },
      { ...j({ mapId: "nuke" }), meuTime: "B" },
    ]);
    expect(rec.get("mirage")).toEqual({ v: 1, d: 1 });
    expect(rec.get("nuke")).toEqual({ v: 0, d: 1 });
  });
});
