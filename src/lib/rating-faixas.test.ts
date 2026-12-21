import { describe, expect, it } from "vitest";
import { faixaRating } from "./rating-faixas";

describe("faixas do Rating", () => {
  it("segue os limites da FACEIT", () => {
    expect(faixaRating(0).key).toBe("ruim");
    expect(faixaRating(0.89).key).toBe("ruim");
    expect(faixaRating(0.9).key).toBe("ok");
    expect(faixaRating(1.29).key).toBe("ok");
    expect(faixaRating(1.3).key).toBe("bom");
    expect(faixaRating(1.79).key).toBe("bom");
    expect(faixaRating(1.8).key).toBe("alto");
    expect(faixaRating(2.4).estrela).toBe(true);
  });

  it("usa o valor arredondado que aparece na tela", () => {
    expect(faixaRating(0.896).key).toBe("ok"); // aparece 0,90
    expect(faixaRating(1.794).key).toBe("bom"); // aparece 1,79
  });
});
