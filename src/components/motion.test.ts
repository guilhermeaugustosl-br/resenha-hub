import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Regras de movimento de docs/ux.md que dá para conferir no código.
const root = join(import.meta.dirname, "..");
const css = readFileSync(join(root, "app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const screens = readdirSync(root, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".tsx") && !f.includes("draft-room") && !f.includes("draft-motion"))
  .map((f) => [f, readFileSync(join(root, f), "utf8")] as const);

/** Passam de 300 ms de propósito: abertura, rodinha e momento raro (aviso, MVP, gráfico do RP). */
const LONG = ["rh-curtain", "rh-scope-in", "rh-draw", "rh-count", "rh-fill", "rh-sino", "rh-anel", "rh-spin", "rh-brilho", "rh-traca"];

describe("movimento", () => {
  it("animação de tela leva até 300 ms", () => {
    const slow = [...css.matchAll(/(rh-[a-z-]+) (\d+)ms(?![^;,]*infinite)/g)].filter(
      ([, name, ms]) => Number(ms) > 300 && !LONG.includes(name),
    );
    expect(slow.map((m) => m[0])).toEqual([]);
    const classes = screens.flatMap(([f, s]) => [...s.matchAll(/duration-(\d+)/g)].filter((m) => Number(m[1]) > 300).map((m) => `${f} ${m[0]}`));
    expect(classes).toEqual([]);
  });

  it("nada anda em velocidade constante", () => {
    expect(css.match(/(animation|transition)[^;]*\blinear\b(?!-)[^;]*;/g) ?? []).toEqual([]);
    expect(screens.filter(([, s]) => /\bease-linear\b/.test(s)).map(([f]) => f)).toEqual([]);
  });

  it("todo efeito tem saída para quem pede menos movimento", () => {
    const reduced = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join();
    for (const name of ["chega", "enche", "carimbo", "sobe", "do-lado", "brilho", "traca", "surge", "nao", "sino", "cai-do-sino", "confirmado", "gaveta", "recado", "cenarios", "stagger", "rh-pop", "page-enter"])
      expect(reduced, name).toContain(`.${name}`);
  });
});
