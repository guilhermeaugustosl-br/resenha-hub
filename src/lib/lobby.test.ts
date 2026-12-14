import { describe, expect, it } from "vitest";
import { afterLeave, canJoinLobby, parseBrasiliaLocal, placeJoin, rosterIsEditable, splitRoster } from "./lobby";

describe("placeJoin", () => {
  it("entra confirmado enquanto há vaga", () => expect(placeJoin(3, 10)).toEqual({ waitlist: false, status: "open" }));
  it("o décimo lota o lobby", () => expect(placeJoin(9, 10)).toEqual({ waitlist: false, status: "full" }));
  it("lotado vai para a fila", () => expect(placeJoin(10, 10)).toEqual({ waitlist: true, status: "full" }));
});

describe("afterLeave", () => {
  it("confirmado sai e o primeiro da fila sobe", () =>
    expect(afterLeave(true, 10, ["a", "b"], 10)).toEqual({ promote: "a", status: "full" }));
  it("confirmado sai sem fila: reabre", () => expect(afterLeave(true, 10, [], 10)).toEqual({ promote: null, status: "open" }));
  it("quem estava na fila sai: nada muda", () =>
    expect(afterLeave(false, 10, ["b"], 10)).toEqual({ promote: null, status: "full" }));
  it("lobby não lotado, confirmado sai", () => expect(afterLeave(true, 4, [], 10)).toEqual({ promote: null, status: "open" }));
});

describe("splitRoster", () => {
  it("ordena por chegada e separa a fila", () => {
    const t = (m: number) => new Date(2026, 0, 1, 0, m);
    const r = splitRoster([
      { id: "c", waitlist: false, joinedAt: t(3) },
      { id: "w", waitlist: true, joinedAt: t(11) },
      { id: "a", waitlist: false, joinedAt: t(1) },
    ]);
    expect(r.confirmed.map((x) => x.id)).toEqual(["a", "c"]);
    expect(r.waitlist.map((x) => x.id)).toEqual(["w"]);
  });
});

describe("rosterIsEditable", () => {
  it("só aberto ou lotado", () => {
    expect(rosterIsEditable("open")).toBe(true);
    expect(rosterIsEditable("full")).toBe(true);
    expect(rosterIsEditable("veto")).toBe(false);
    expect(rosterIsEditable("cancelled")).toBe(false);
  });
});

describe("parseBrasiliaLocal", () => {
  it("21h em Brasília = 00h UTC do dia seguinte", () =>
    expect(parseBrasiliaLocal("2026-12-12T21:00")?.toISOString()).toBe("2026-12-13T00:00:00.000Z"));
  it("recusa formato inválido", () => {
    expect(parseBrasiliaLocal("12/12/2026 21:00")).toBeNull();
    expect(parseBrasiliaLocal("")).toBeNull();
  });
});

describe("canJoinLobby", () => {
  it("sem SteamID não entra", () => expect(canJoinLobby({ steamId64: null })).toBe(false));
  it("SteamID vazio não entra", () => expect(canJoinLobby({ steamId64: "" })).toBe(false));
  it("com SteamID entra", () => expect(canJoinLobby({ steamId64: "76561198000000001" })).toBe(true));
});
