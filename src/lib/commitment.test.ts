import { describe, expect, it } from "vitest";
import {
  commitmentLabel,
  commitmentScore,
  finalRating,
  matchesToRecover,
  ratingPenalty,
  type CommitmentEvent,
} from "./commitment";
import { patente, pontos } from "./patentes";

const at = (min: number) => new Date(Date.UTC(2026, 11, 12, 20, min));
const ev = (min: number, kind: CommitmentEvent["kind"]): CommitmentEvent => ({ at: at(min), kind });

describe("Nível de Comprometimento", () => {
  it("começa em 100; no-show tira 10, abandono tira 20", () => {
    expect(commitmentScore([])).toBe(100);
    expect(commitmentScore([ev(0, "no_show")])).toBe(90);
    expect(commitmentScore([ev(0, "abandon")])).toBe(80);
    expect(commitmentScore([ev(0, "no_show"), ev(1, "abandon")])).toBe(70);
  });
  it("partida jogada depois da falta devolve 5, até 100", () => {
    expect(commitmentScore([ev(0, "no_show"), ev(1, "match")])).toBe(95);
    expect(commitmentScore([ev(0, "no_show"), ev(1, "match"), ev(2, "match"), ev(3, "match")])).toBe(100);
  });
  it("partida jogada antes da falta não vira crédito", () => {
    expect(commitmentScore([ev(0, "match"), ev(1, "match"), ev(2, "no_show")])).toBe(90);
  });
  it("ordem não importa na entrada, só o horário", () => {
    expect(commitmentScore([ev(2, "match"), ev(0, "abandon")])).toBe(85);
  });
  it("não passa de 0", () => {
    expect(commitmentScore(Array.from({ length: 8 }, (_, i) => ev(i, "abandon")))).toBe(0);
  });
  it("desconto no Rating: 0,1 por ponto perdido", () => {
    expect(ratingPenalty(100)).toBe(0);
    expect(ratingPenalty(90)).toBe(1);
    expect(ratingPenalty(80)).toBe(2);
    expect(ratingPenalty(0)).toBe(10);
    expect(finalRating(17, 90)).toBe(16);
    expect(finalRating(17.25, 100)).toBe(17.25);
  });
  it("partidas para recuperar e rótulo", () => {
    expect(matchesToRecover(100)).toBe(0);
    expect(matchesToRecover(90)).toBe(2);
    expect(matchesToRecover(70)).toBe(6);
    expect(commitmentLabel(100)).toBe("Exemplar");
    expect(commitmentLabel(85)).toBe("Bom");
    expect(commitmentLabel(60)).toBe("Regular");
    expect(commitmentLabel(40)).toBe("Baixo");
  });
  it("patente usa o Rating já com o desconto", () => {
    // μ 30, σ 4 → skill 18 → 360 pontos; com no-show (−1,0) → 340.
    expect(pontos(30, 4)).toBe(360);
    expect(pontos(30, 4, ratingPenalty(90))).toBe(340);
    const p = patente({ mu: 30, sigma: 4, jogadas: 10, desconto: ratingPenalty(90) });
    expect(p.kind === "patente" && p.pontos).toBe(340);
  });
});
