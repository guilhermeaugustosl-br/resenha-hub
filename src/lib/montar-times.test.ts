import { describe, expect, it } from "vitest";
import {
  linkWhatsApp,
  podeSortear,
  sortear,
  textoWhatsApp,
  type Pessoa,
} from "./montar-times";

const gente = (n: number): Pessoa[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    nickname: `J${i}`,
    mu: 15 + i * 2,
    sigma: 3,
  }));

describe("montar times rápido", () => {
  it("só aceita número par entre 4 e 10", () => {
    expect([3, 4, 5, 6, 8, 10, 12].map(podeSortear)).toEqual([
      false, true, false, true, true, true, false,
    ]);
    expect(() => sortear(gente(5))).toThrow();
  });

  it("divide 10 em 5 x 5 sem repetir ninguém e com chance perto de 50%", () => {
    const s = sortear(gente(10), () => 0.3);
    expect(s.a).toHaveLength(5);
    expect(s.b).toHaveLength(5);
    const ids = new Set([...s.a, ...s.b].map((p) => p.id));
    expect(ids.size).toBe(10);
    expect(Math.abs(s.winA - 0.5)).toBeLessThan(0.1);
  });

  it("texto do WhatsApp lista os dois times", () => {
    const s = sortear(gente(4), () => 0.9);
    const t = textoWhatsApp(s, "https://x.test/l");
    expect(t).toContain("*Time A*");
    expect(t).toContain("*Time B*");
    for (const p of [...s.a, ...s.b]) expect(t).toContain(`• ${p.nickname}`);
    expect(t.endsWith("https://x.test/l")).toBe(true);
    expect(linkWhatsApp("a b")).toBe("https://wa.me/?text=a%20b");
  });
});
