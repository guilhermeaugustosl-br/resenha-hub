import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Lê as cores de verdade do globals.css: trocar um token por um tom apagado quebra aqui.
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

const color = (token: string) => {
  const hex = css.match(new RegExp(`--color-${token}:\\s*#([0-9a-f]{6})\\b`))?.[1];
  if (!hex) throw new Error(`Cor --color-${token} não encontrada`);
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
};
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** Cor `alpha` por cima de um fundo cheio, como `bg-ok/12`. */
const over = (top: number[], bottom: number[], alpha: number) => top.map((v, i) => v * alpha + bottom[i] * (1 - alpha));

const SURFACES = ["zinc-950", "zinc-900", "superficie-alta"];

describe("contraste das cores (WCAG AA)", () => {
  it.each(["zinc-100", "zinc-300", "zinc-400", "amber-300", "amber-400", "azul-hi", "vitoria", "derrota-hi", "ok", "ruim", "impacto"])(
    "texto %s tem 4,5:1 em todas as superfícies",
    (text) => {
      for (const s of SURFACES) expect(contrast(color(text), color(s)), s).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(["linha-campo", "azul", "derrota", "amber-500"])("contorno %s tem 3:1 em todas as superfícies", (line) => {
    for (const s of SURFACES) expect(contrast(color(line), color(s)), s).toBeGreaterThanOrEqual(3);
  });

  it.each(["amber-300", "amber-400", "amber-500", "ok"])("texto escuro do botão tem 4,5:1 sobre %s", (bg) => {
    expect(contrast(color("zinc-950"), color(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ["amber-300", "amber-500", 0.15],
    ["azul-hi", "azul", 0.17],
    ["ok", "ok", 0.12],
    ["ruim", "ruim", 0.12],
    ["vitoria", "vitoria", 0.12],
    ["derrota-hi", "derrota", 0.12],
  ] as const)("selo: texto %s sobre %s translúcido tem 4,5:1", (text, bg, alpha) => {
    for (const s of SURFACES) expect(contrast(color(text), over(color(bg), color(s), alpha)), s).toBeGreaterThanOrEqual(4.5);
  });
});
