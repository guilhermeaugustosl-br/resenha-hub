import { describe, expect, it } from "vitest";
import { confrontos, resumo, type Partida } from "./rivalidades";

// eu e amigo sempre juntos; rival sempre contra; chato ganha de mim
const partidas: Partida[] = [
  { matchId: "1", winner: "A", jogadores: [{ playerId: "eu", team: "A" }, { playerId: "amigo", team: "A" }, { playerId: "rival", team: "B" }, { playerId: "chato", team: "B" }] },
  { matchId: "2", winner: "A", jogadores: [{ playerId: "eu", team: "A" }, { playerId: "amigo", team: "A" }, { playerId: "rival", team: "B" }, { playerId: "chato", team: "A" }] },
  { matchId: "3", winner: "B", jogadores: [{ playerId: "eu", team: "A" }, { playerId: "amigo", team: "B" }, { playerId: "rival", team: "A" }, { playerId: "chato", team: "B" }] },
  { matchId: "4", winner: "B", jogadores: [{ playerId: "eu", team: "A" }, { playerId: "chato", team: "B" }] },
  { matchId: "5", winner: "B", jogadores: [{ playerId: "outro", team: "A" }, { playerId: "chato", team: "B" }] },
];

describe("rivalidades", () => {
  it("separa contra e com", () => {
    const { contra, com } = confrontos("eu", partidas);
    expect(contra.find((c) => c.playerId === "rival")).toEqual({ playerId: "rival", jogos: 2, v: 2, d: 0 });
    expect(contra.find((c) => c.playerId === "chato")).toEqual({ playerId: "chato", jogos: 3, v: 1, d: 2 });
    expect(com.find((c) => c.playerId === "amigo")).toEqual({ playerId: "amigo", jogos: 2, v: 2, d: 0 });
    expect(com.find((c) => c.playerId === "outro")).toBeUndefined();
  });

  it("freguês, algoz e dupla", () => {
    const r = resumo("eu", partidas);
    expect(r.fregueses.map((c) => c.playerId)).toEqual(["rival"]);
    expect(r.algozes.map((c) => c.playerId)).toEqual(["chato"]);
    expect(r.melhoresDuplas.map((c) => c.playerId)).toEqual(["amigo"]);
    expect(r.pioresDuplas).toEqual([]);
  });

  it("ignora quem tem menos jogos que o mínimo", () => {
    expect(resumo("eu", partidas, 3).fregueses).toEqual([]);
  });
});
