import { describe, expect, it } from "vitest";
import { EMPTY_SAVED, isNewPlayer, parseSaved, pendingTours, placeCard, TOURS, toursFor } from "./tours";

describe("tours", () => {
  it("jogador não vê o tour de organizador", () => {
    expect(toursFor("member", true).map((t) => t.id)).not.toContain("organizador");
    expect(toursFor("organizer", true).map((t) => t.id)).toContain("organizador");
  });

  it("tour do TeamSpeak só existe com um TS ligado ao site", () => {
    expect(toursFor("member", false).map((t) => t.id)).not.toContain("teamspeak");
    expect(toursFor("member", true).map((t) => t.id)).toContain("teamspeak");
  });

  it("passo de tocar sempre tem alvo, e os ids não repetem", () => {
    for (const t of TOURS) for (const s of t.steps) if (s.click || s.optional) expect(s.target, s.title).toBeTruthy();
    expect(new Set(TOURS.map((t) => t.id)).size).toBe(TOURS.length);
  });
});

it("tour abre sozinho só para cadastro recente", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  expect(isNewPlayer(new Date("2026-12-22T11:59:00Z"), now)).toBe(true);
  expect(isNewPlayer(new Date("2026-12-10T12:00:00Z"), now)).toBe(false);
});

describe("pendingTours", () => {
  const all = toursFor("member", true).map((t) => t.id);
  it("o que ficou pela metade vem na frente e o feito sai", () => {
    const [a, b, c] = all;
    const ids = pendingTours("member", true, { [a]: { step: 0, done: true }, [c]: { step: 2, done: false } }).map((t) => t.id);
    expect(ids.slice(0, 2)).toEqual([c, b]);
    expect(ids).not.toContain(a);
  });
  it("com todos feitos não sobra nenhum", () => {
    expect(pendingTours("member", true, Object.fromEntries(all.map((id) => [id, { step: 0, done: true }])))).toEqual([]);
  });
});

describe("parseSaved", () => {
  it("ignora lixo", () => {
    expect(parseSaved(null)).toEqual(EMPTY_SAVED);
    expect(parseSaved("{oi")).toEqual(EMPTY_SAVED);
    expect(parseSaved('{"progress":{"naoexiste":{"step":1},"geral":{"step":"x"}}}')).toEqual(EMPTY_SAVED);
  });
  it("prende o passo no tamanho atual do tour", () => {
    const total = TOURS.find((t) => t.id === "geral")!.steps.length;
    expect(parseSaved('{"progress":{"geral":{"step":99}},"invited":true}')).toEqual({
      progress: { geral: { step: total - 1, done: false } },
      invited: true,
    });
  });
});

describe("placeCard", () => {
  const view = { width: 390, height: 800 };
  const card = { width: 350, height: 240 };
  it("embaixo, em cima ou no meio, sem sair da tela", () => {
    expect(placeCard({ top: 10, left: 340, width: 40, height: 40 }, card, view)).toMatchObject({ top: 66, left: 28, arrow: { side: "top" } });
    expect(placeCard({ top: 740, left: 0, width: 80, height: 56 }, card, view)).toMatchObject({ top: 484, left: 12, arrow: { side: "bottom" } });
    expect(placeCard(null, card, view)).toMatchObject({ top: 280, left: 20, arrow: null });
  });
  it("alvo ainda abaixo da tela: o balão não sai junto", () => {
    expect(placeCard({ top: 1500, left: 0, width: 390, height: 48 }, card, view)).toMatchObject({ top: 548 });
  });
  it("alvo maior que a tela: gruda embaixo, sem pontinha", () => {
    expect(placeCard({ top: 60, left: 0, width: 390, height: 736 }, card, view)).toMatchObject({ top: 548, arrow: null });
  });
});
