import { describe, expect, it } from "vitest";
import {
  escada,
  nomePatente,
  patente,
  PONTOS_ULTIMA_DIVISAO,
  pontos,
  variacaoPontos,
} from "./patentes";

describe("patentes", () => {
  it("novato começa com 0 pontos", () => {
    expect(pontos(25, 25 / 3)).toBe(0);
  });

  it("pontos nunca ficam negativos", () => {
    expect(pontos(10, 8)).toBe(0);
  });

  it("calibra nas 5 primeiras partidas", () => {
    const p = patente({ mu: 30, sigma: 3, jogadas: 2 });
    expect(p).toEqual({ kind: "calibrando", jogadas: 2, faltam: 3 });
    expect(nomePatente(p)).toBe("Calibrando 2/5");
  });

  it("divide em degraus de 25 pontos", () => {
    // nota 2 → 40 pontos → Recruta II (25 a 49)
    const p = patente({ mu: 11, sigma: 3, jogadas: 5 });
    expect(p.kind === "patente" && p.pontos).toBe(40);
    expect(nomePatente(p)).toBe("Recruta II");
    expect(p.kind === "patente" && p.proxima).toBe(10);
  });

  it("troca de patente a cada 3 divisões", () => {
    // nota 4 → 80 pontos → Soldado I (75 a 99)
    expect(nomePatente(patente({ mu: 13, sigma: 3, jogadas: 9 }))).toBe(
      "Soldado I",
    );
  });

  it("para em Brigadeiro III", () => {
    const p = patente({ mu: 60, sigma: 2, jogadas: 30 });
    expect(nomePatente(p)).toBe("Brigadeiro III");
    expect(p.kind === "patente" && p.proxima).toBeNull();
  });

  it("topo só para os 3 primeiros do ranking em Brigadeiro III", () => {
    expect(nomePatente(patente({ mu: 60, sigma: 2, jogadas: 30 }, 2))).toBe(
      "Marechal",
    );
    expect(nomePatente(patente({ mu: 60, sigma: 2, jogadas: 30 }, 4))).toBe(
      "Brigadeiro III",
    );
    expect(nomePatente(patente({ mu: 20, sigma: 2, jogadas: 30 }, 1))).not.toBe(
      "Marechal",
    );
  });

  it("variação de pontos numa vitória", () => {
    expect(
      variacaoPontos({ mu: 25, sigma: 3 }, { mu: 26, sigma: 2.9 }),
    ).toBe(26);
  });

  it("escada tem 24 degraus contínuos", () => {
    const e = escada();
    expect(e).toHaveLength(24);
    expect(e[0]).toEqual({ nome: "Recruta I", de: 0, ate: 24 });
    expect(e[23]).toEqual({
      nome: "Brigadeiro III",
      de: PONTOS_ULTIMA_DIVISAO,
      ate: null,
    });
  });
});
