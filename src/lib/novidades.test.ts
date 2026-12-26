import { existsSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { NOVIDADES } from "./novidades";

const PASTA = "public/novidades/midia";

test("cada novidade tem o seu arquivo, sem repetir nem sobrar", () => {
  const esperados = NOVIDADES.flatMap((n) => (n.video ? [`${n.id}.mp4`, `${n.id}.webp`] : [`${n.id}.webp`]));
  expect(new Set(esperados).size).toBe(esperados.length);
  for (const f of esperados) expect(existsSync(`${PASTA}/${f}`), f).toBe(true);
  expect(readdirSync(PASTA).sort()).toEqual([...esperados].sort());
});
