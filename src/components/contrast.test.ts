import { readFileSync } from "node:fs";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Delta, Disclosure, ResultMark, Score, Stat, StatPanel } from "@/components/data";
import { RatingBadge } from "@/components/rating-badge";
import { Alert, Badge, Button, Check, Field, Select, Textarea } from "@/components/ui";

// Mede o contraste das peças de verdade: desenha cada uma, lê as classes de cor que ela usa
// e busca os valores no globals.css. Trocar a cor de uma peça ou de um token passa por aqui.
type Rgb = number[];
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

const hex = (value: string): Rgb => [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
const findColor = (token: string) => css.match(new RegExp(`--color-${token}:\\s*#([0-9a-f]{6})\\b`))?.[1];
const color = (token: string) => {
  const value = findColor(token);
  if (!value) throw new Error(`Cor --color-${token} não encontrada`);
  return hex(value);
};
/** As cores do degradê de um painel, da mais clara à mais escura. */
const gradient = (utility: string) => {
  const block = css.match(new RegExp(`@utility ${utility} \\{[^}]*?background: linear-gradient\\(([^;]*)\\);`))?.[1] ?? "";
  const stops = [...block.matchAll(/#([0-9a-f]{6})/g)].map((m) => hex(m[1]));
  if (stops.length < 2) throw new Error(`Degradê de ${utility} não encontrado`);
  return stops;
};

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** Cor `alpha` por cima de um fundo cheio, como `bg-ok/12`. */
const over = (top: Rgb, bottom: Rgb, alpha: number) => top.map((v, i) => v * alpha + bottom[i] * (1 - alpha));

/** Onde as peças podem ficar: na página, num cartão atual e em cada ponto dos painéis novos. */
const SURFACES: [string, Rgb][] = [
  ["página", color("zinc-950")],
  ["zinc-900", color("zinc-900")],
  ["superficie-alta", color("superficie-alta")],
  ...["painel", "painel-destaque"].flatMap((u) => gradient(u).map((c, i): [string, Rgb] => [`${u} ${i}`, c])),
];

/** Cor da última classe `prefix-token` ou `prefix-token/opacidade`; ignora as que não são cor (`text-sm`). */
function pick(classes: string[], prefix: string) {
  return classes
    .map((c) => c.match(new RegExp(`^${prefix}-([a-z]+(?:-[a-z0-9]+)*)(?:/(\\d+))?$`)))
    .filter((m) => m && findColor(m[1]))
    .map((m) => ({ rgb: color(m![1]), alpha: Number(m![2] ?? 100) / 100 }))
    .at(-1);
}

type Pair = { what: string; ratio: number; min: number };

/** Percorre o HTML da peça e devolve cada texto e contorno com o seu contraste. */
function measure(element: ReactElement, surface: Rgb, state: "normal" | "hover"): Pair[] {
  const pairs: Pair[] = [];
  const stack: { fg: Rgb; bgs: Rgb[] }[] = [{ fg: color("zinc-100"), bgs: [surface] }];
  for (const [, close, tag, attrs = "", selfClose, text] of renderToStaticMarkup(element).matchAll(
    /<(\/?)([a-z]+)((?:\s[^>]*?)?)(\/?)>|([^<]+)/g,
  )) {
    const top = stack.at(-1)!;
    if (text?.trim()) {
      for (const bg of top.bgs) pairs.push({ what: `texto "${text}"`, ratio: contrast(top.fg, bg), min: 4.5 });
    }
    if (!tag) continue;
    if (close) {
      stack.pop();
      continue;
    }
    const all = (attrs.match(/class="([^"]*)"/)?.[1] ?? "").split(/\s+/);
    const invalid = attrs.includes('aria-invalid="true"');
    const classes = [
      ...all.filter((c) => !c.includes(":")),
      ...(state === "hover" ? all.filter((c) => /(^|:)hover:/.test(c)).map((c) => c.replace(/.*hover:/, "")) : []),
      ...(invalid ? all.filter((c) => c.startsWith("aria-invalid:")).map((c) => c.slice(13)) : []),
    ];
    const fills = [pick(classes, "bg"), pick(classes, "from"), pick(classes, "to")].filter((f) => f !== undefined);
    const bgs = fills.length ? top.bgs.flatMap((bg) => fills.map((f) => over(f.rgb, bg, f.alpha))) : top.bgs;
    const line = pick(classes, "border");
    // Contorno só precisa de 3:1 quando mostra onde fica o controle; no aviso ele é enfeite.
    if (line && /^(button|input|select|textarea)$/.test(tag)) {
      for (const bg of [...top.bgs, ...bgs]) {
        pairs.push({ what: `contorno de <${tag}>`, ratio: contrast(over(line.rgb, bg, line.alpha), bg), min: 3 });
      }
    }
    if (!selfClose && !/^(input|br)$/.test(tag)) stack.push({ fg: pick(classes, "text")?.rgb ?? top.fg, bgs });
  }
  return pairs;
}

const text = { label: "Rótulo", name: "x", hint: "Dica", required: true };
const PIECES: [string, ReactElement][] = [
  ...(["principal", "secundario", "leve", "confirmar", "perigo"] as const).map((variant): [string, ReactElement] => [
    `Button ${variant}`,
    h(Button, { variant }, "Ação"),
  ]),
  ...(["neutro", "ouro", "azul", "ok", "ruim", "vitoria", "derrota"] as const).map((tone): [string, ReactElement] => [
    `Badge ${tone}`,
    h(Badge, { tone, children: "Estado" }),
  ]),
  ...(["error", "ok", "info"] as const).map((kind): [string, ReactElement] => [
    `Alert ${kind}`,
    h(Alert, { kind, children: "Aviso" }),
  ]),
  ...[true, false].flatMap((won): [string, ReactElement][] => [
    [`ResultMark ${won ? "V" : "D"}`, h(ResultMark, { won })],
    [`Score ${won ? "vitória" : "derrota"}`, h(Score, { first: 13, second: 8, won })],
    [`Score de fora ${won ? "A" : "B"}`, h(Score, { first: 13, second: 8, won: null, firstWon: won })],
  ]),
  ...[30, -25, 0].map((value): [string, ReactElement] => [`Delta ${value}`, h(Delta, { value })]),
  ...[0.7, 1, 1.5, 1.9].map((value): [string, ReactElement] => [`RatingBadge ${value}`, h(RatingBadge, { value })]),
  ["Stat", h(StatPanel, null, h(Stat, { label: "ADR", hint: "dano por round", children: "97,5" }), h(Stat, { mini: true, label: "Rounds", children: "135" }))],
  ["Disclosure", h(Disclosure, { title: "Como funciona", children: "Texto" })],
  ...[undefined, "Erro"].flatMap((error): [string, ReactElement][] => [
    [`Field ${error ?? "normal"}`, h(Field, { ...text, error })],
    [`Field senha ${error ?? "normal"}`, h(Field, { ...text, error, type: "password" })],
    [`Select ${error ?? "normal"}`, h(Select, { ...text, error }, h("option", null, "Opção"))],
    [`Textarea ${error ?? "normal"}`, h(Textarea, { ...text, error, defaultValue: "Texto" })],
    [`Check ${error ?? "normal"}`, h(Check, { label: "Entendi", name: "x", hint: "Dica", error })],
  ]),
];

describe("contraste das peças (WCAG AA)", () => {
  it.each(PIECES)("%s", (_, element) => {
    for (const state of ["normal", "hover"] as const) {
      for (const [name, surface] of SURFACES) {
        const pairs = measure(element, surface, state);
        expect(pairs.length).toBeGreaterThan(0);
        for (const p of pairs) expect(p.ratio, `${p.what} em ${name} (${state})`).toBeGreaterThanOrEqual(p.min);
      }
    }
  });
});

// Cores que ainda não estão em nenhuma peça, mas que as telas vão usar.
describe("contraste das cores avulsas (WCAG AA)", () => {
  it.each(["zinc-300", "zinc-400", "amber-300", "amber-400", "azul-hi", "vitoria", "derrota-hi", "ok", "ruim", "impacto"])(
    "texto %s tem 4,5:1",
    (token) => {
      for (const [name, s] of SURFACES) expect(contrast(color(token), s), name).toBeGreaterThanOrEqual(4.5);
    },
  );
  it.each(["linha-campo", "azul", "derrota", "amber-400"])("traço %s tem 3:1", (token) => {
    for (const [name, s] of SURFACES) expect(contrast(color(token), s), name).toBeGreaterThanOrEqual(3);
  });
});
