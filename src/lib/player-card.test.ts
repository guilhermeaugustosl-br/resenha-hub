import { describe, expect, it } from "vitest";
import { adrTone, kdTone, statSample, winPct, winTone } from "./player-card";

describe("card de stats: amostra e cores", () => {
  it("amostra: nenhuma, pequena (<3 partidas com stats) e ok", () => {
    expect(statSample(0)).toBe("none");
    expect(statSample(2)).toBe("small");
    expect(statSample(3)).toBe("ok");
  });

  it("K/D: acima de 1 positivo, abaixo negativo, 1 neutro", () => {
    expect(kdTone(1.2, "ok")).toBe("pos");
    expect(kdTone(0.8, "ok")).toBe("neg");
    expect(kdTone(1, "ok")).toBe("neutral");
  });

  it("ADR pela referência 65–80", () => {
    expect(adrTone(85, "ok")).toBe("pos");
    expect(adrTone(72, "ok")).toBe("neutral");
    expect(adrTone(60, "ok")).toBe("neg");
  });

  it("sem dado ou amostra pequena fica cinza (não sugere bom/ruim)", () => {
    expect(kdTone(2, "small")).toBe("muted");
    expect(kdTone(null, "ok")).toBe("muted");
    expect(adrTone(120, "none")).toBe("muted");
    expect(winTone(100, 2)).toBe("muted");
    expect(winTone(null, 0)).toBe("muted");
  });

  it("taxa de vitórias", () => {
    expect(winPct(0, 0)).toBeNull();
    expect(winPct(2, 3)).toBe(67);
    expect(winTone(60, 10)).toBe("pos");
    expect(winTone(50, 10)).toBe("neutral");
    expect(winTone(40, 10)).toBe("neg");
  });
});
