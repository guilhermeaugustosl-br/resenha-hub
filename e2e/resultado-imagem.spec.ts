import { readFileSync } from "node:fs";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import { E2E_PASSWORD } from "./support/db.mjs";
import { players } from "./support/flow";

// "Compartilhar resultado": a imagem da partida encerrada, o compartilhamento do
// celular (simulado: o navegador de teste não tem um) e o download.
// As partidas são criadas direto no banco e apagadas no fim, para não mexer nos
// números que os outros testes conferem. As imagens ficam em test-results/.
test.describe.configure({ mode: "serial" });

const db = () => postgres(process.env.DATABASE_URL!, { max: 1 });
const lobbies: string[] = [];
const ids: Record<string, string> = {};
const viewer = players[10];

type Seed = { format?: "bo1" | "bo3"; practice?: boolean; stats?: "completa" | "sem-multikills" | "nenhuma"; voided?: boolean };

async function seed(sql: postgres.Sql, { format = "bo1", practice = false, stats = "completa", voided = false }: Seed = {}) {
  const squad = await sql`select id from players where nickname in ${sql(players.slice(0, 10).map((p) => p.nick))} order by nickname`;
  const [l] = await sql`insert into lobbies (created_by, format, status, practice) values (${squad[0].id}, ${format}, 'finished', ${practice}) returning id`;
  lobbies.push(l.id);
  const [m] = await sql`
    insert into matches (lobby_id, format, winner, finished_at, practice, captain_a, captain_b)
    values (${l.id}, ${format}, ${voided ? null : "B"}, now(), ${practice}, ${squad[0].id}, ${squad[5].id}) returning id`;
  const maps = await sql`select id from maps where slug in ('de_mirage', 'de_inferno', 'de_nuke') order by name desc`;
  const scores = format === "bo1" ? [[8, 13]] : [[8, 13], [13, 10], [11, 13]];
  for (const [i, [a, b]] of scores.entries())
    await sql`insert into match_maps (match_id, "order", map_id, score_a, score_b) values (${m.id}, ${i + 1}, ${maps[i].id}, ${a}, ${b})`;
  for (const [i, p] of squad.entries()) {
    await sql`insert into match_players (match_id, player_id, team, mu_before, sigma_before, mu_after, sigma_after, perf_factor)
      values (${m.id}, ${p.id}, ${i < 5 ? "A" : "B"}, 25, 8, 25.5, 7.9, ${stats === "completa" ? 1 : null})`;
    if (stats === "nenhuma") continue;
    for (const [o, [a, b]] of scores.entries()) {
      const kills = i < 5 ? 8 + i : 12 + i;
      await sql`insert into match_player_map_stats
        (match_id, map_order, player_id, kills, deaths, assists, damage, headshot_kills, rounds_played, mvps, k1, k2, k3)
        values (${m.id}, ${o + 1}, ${p.id}, ${kills}, ${i < 5 ? 15 : 9 + (i % 3)}, ${i % 6}, ${kills * 95}, 5, ${a + b}, 2,
          ${kills - 4}, ${stats === "completa" ? 2 : 0}, 0)`;
    }
  }
  return m.id as string;
}

test.beforeAll(async () => {
  const sql = db();
  try {
    ids.completa = await seed(sql);
    ids.semMvp = await seed(sql, { stats: "sem-multikills" });
    ids.treino = await seed(sql, { practice: true });
    ids.serie = await seed(sql, { format: "bo3" });
    ids.semStats = await seed(sql, { stats: "nenhuma" });
    ids.anulada = await seed(sql, { voided: true });
  } finally {
    await sql.end();
  }
});
test.afterAll(async () => {
  const sql = db();
  await sql`delete from matches where lobby_id in ${sql(lobbies)}`;
  await sql`delete from lobbies where id in ${sql(lobbies)}`;
  await sql.end();
});

async function open(browser: Browser, options: Parameters<Browser["newContext"]>[0] = {}, share?: "ok" | "cancela" | "recusa-uma-vez") {
  const ctx = await browser.newContext({ locale: "pt-BR", ...options });
  const page = await ctx.newPage();
  await page.addInitScript((mode) => {
    const w = window as unknown as { enviados: { name: string; type: string; size: number; extras: string[] }[] };
    w.enviados = [];
    let calls = 0;
    const set = (name: string, value: unknown) => Object.defineProperty(navigator, name, { value, configurable: true });
    set("canShare", mode ? (d: ShareData) => !!d.files?.length : undefined);
    set("share", async (d: ShareData) => {
      calls++;
      if (mode === "cancela") throw new DOMException("cancelado", "AbortError");
      if (mode === "recusa-uma-vez" && calls === 1) throw new DOMException("sem toque", "NotAllowedError");
      const f = d.files![0];
      w.enviados.push({ name: f.name, type: f.type, size: f.size, extras: Object.keys(d).filter((k) => k !== "files") });
    });
  }, share);
  await page.goto("/login");
  await page.getByLabel("E-mail", { exact: true }).fill(viewer.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  return page;
}
const button = (page: Page) => page.getByRole("button", { name: "Compartilhar resultado" });
const sent = (page: Page) => page.evaluate(() => (window as unknown as { enviados: { name: string; type: string; size: number; extras: string[] }[] }).enviados);

/** Largura e altura escritas no cabeçalho do PNG. */
function pngSize(path: string) {
  const b = readFileSync(path);
  expect(b.subarray(1, 4).toString()).toBe("PNG");
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

test("computador: baixa a imagem de cada tipo de partida e avisa", async ({ browser }) => {
  // Mesmo com compartilhamento disponível, no computador o combinado é baixar.
  const page = await open(browser, {}, "ok");
  const heights: Record<string, number> = {};
  for (const key of ["completa", "semMvp", "treino", "serie", "semStats"]) {
    await page.goto(`/partidas/${ids[key]}`);
    const waiting = page.waitForEvent("download");
    await button(page).click();
    const file = await waiting;
    expect(file.suggestedFilename()).toMatch(/^resenha-hub-[a-z0-9-]+-\d{2}-\d{2}-\d{4}\.png$/);
    const path = `test-results/resultado-${key}.png`;
    await file.saveAs(path);
    const size = pngSize(path);
    expect(size.width).toBe(1080);
    heights[key] = size.height;
    await expect(page.getByText("Imagem baixada.")).toBeVisible();
  }
  expect(await sent(page)).toEqual([]);
  // Sem MVP oficial (dados estimados ou treino) não há faixa de MVP; a série ganha a faixa dos mapas.
  expect(heights.semMvp).toBeLessThan(heights.completa);
  expect(heights.treino).toBeLessThan(heights.completa);
  expect(heights.serie).toBeGreaterThan(heights.completa);
  await page.context().close();
});

/** Guarda cada texto escrito na arte, com a cor. */
const recordTexts = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { textos: [string, string][] };
    w.textos = [];
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (value, ...rest) {
      w.textos.push([value, String(this.fillStyle)]);
      return original.call(this, value, ...rest);
    };
  });
async function artTexts(page: Page) {
  const waiting = page.waitForEvent("download");
  await button(page).click();
  await waiting;
  return page.evaluate(() => (window as unknown as { textos: [string, string][] }).textos);
}
/** Os números de cada jogador na tabela da página. */
const pageRows = (page: Page) =>
  page.locator("table.tabela").evaluateAll((tables) =>
    tables.flatMap((t) => {
      const heads = [...t.querySelectorAll("thead th")].map((h) => h.textContent!.trim());
      return [...t.querySelectorAll("tbody tr")].map((tr) => {
        const cell = (name: string) => tr.children[heads.indexOf(name)]?.textContent?.trim() ?? "";
        return {
          nick: tr.querySelector("a")!.textContent!,
          kda: `${cell("K")}/${cell("D")}/${cell("A")}`,
          rating: cell("Rating").match(/\d+,\d\d/)![0],
          rp: cell("RP").match(/[+−]\d+$/)![0],
        };
      });
    }),
  );
const GREEN = "#00d492";
const CREAM = "#f3e6d0";

test("os números da arte são os da página, com vencedor em verde e perdedor em creme", async ({ browser }) => {
  const page = await open(browser);
  await recordTexts(page);
  for (const key of ["completa", "serie"]) {
    await page.goto(`/partidas/${ids[key]}`);
    const rows = await pageRows(page);
    expect(rows).toHaveLength(10);
    const texts = await artTexts(page);
    const values = texts.map(([v]) => v);
    for (const r of rows) {
      // A última vez que o nick aparece é na tabela da arte (a primeira pode ser a faixa do MVP).
      const at = values.lastIndexOf(r.nick);
      expect(values.slice(at, at + 4)).toEqual([r.nick, r.kda, r.rating, r.rp]);
    }
    // O MVP é o que a página mostra.
    const mvp = await page.locator(".painel-destaque h3").textContent();
    expect(values[values.indexOf("MVP DA PARTIDA") + 1]).toBe(mvp);
    const score = texts.slice(values.indexOf("VENCEDOR") + 1).filter(([v]) => /^\d+$/.test(v));
    expect(score).toEqual(
      key === "completa"
        ? [["13", GREEN], ["8", CREAM]]
        : [["2", GREEN], ["1", CREAM], ["13", GREEN], ["8", CREAM], ["10", CREAM], ["13", GREEN], ["13", GREEN], ["11", CREAM]],
    );
  }
  await page.context().close();
});

test("sem MVP oficial, a arte não fala em MVP da partida", async ({ browser }) => {
  const page = await open(browser);
  await recordTexts(page);
  for (const key of ["semMvp", "treino", "semStats"]) {
    await page.goto(`/partidas/${ids[key]}`);
    expect((await artTexts(page)).map(([v]) => v)).not.toContain("MVP DA PARTIDA");
  }
  await page.context().close();
});

test("série: a imagem é da série toda mesmo com um mapa escolhido", async ({ browser }) => {
  const page = await open(browser);
  const files: Buffer[] = [];
  for (const query of ["", "?mapa=2"]) {
    await page.goto(`/partidas/${ids.serie}${query}`);
    const waiting = page.waitForEvent("download");
    await button(page).click();
    files.push(readFileSync(await (await waiting).path()));
  }
  expect(files[0].equals(files[1])).toBe(true);
  await page.context().close();
});

test("celular: abre o compartilhamento do aparelho só com o arquivo", async ({ browser }) => {
  const page = await open(browser, devices["Pixel 7"], "ok");
  await page.goto(`/partidas/${ids.completa}`);
  await button(page).tap();
  await expect(page.getByText("Imagem enviada para o app que você escolheu.")).toBeVisible();
  const [file, ...others] = await sent(page);
  expect(others).toEqual([]);
  expect(file).toMatchObject({ type: "image/png", extras: [] });
  expect(file.size).toBeGreaterThan(50_000);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
  await page.context().close();
});

test("celular: fechar o compartilhamento não é erro", async ({ browser }) => {
  const page = await open(browser, devices["Pixel 7"], "cancela");
  await page.goto(`/partidas/${ids.completa}`);
  await button(page).tap();
  await expect(button(page)).toBeEnabled();
  await expect(page.getByText(/Imagem enviada|Não deu para gerar|A imagem está pronta/)).toHaveCount(0);
  await page.context().close();
});

test("celular: se o navegador recusar, a pessoa toca de novo", async ({ browser }) => {
  const page = await open(browser, devices["Pixel 7"], "recusa-uma-vez");
  await page.goto(`/partidas/${ids.completa}`);
  await button(page).tap();
  await page.getByRole("button", { name: "Escolher o app" }).tap();
  await expect(page.getByText("Imagem enviada para o app que você escolheu.")).toBeVisible();
  expect(await sent(page)).toHaveLength(1);
  await page.context().close();
});

test("celular sem compartilhamento de arquivo: oferece o download", async ({ browser }) => {
  const page = await open(browser, devices["iPhone 13"]);
  await page.goto(`/partidas/${ids.completa}`);
  await button(page).tap();
  await expect(page.getByText("Este navegador não compartilha imagens.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Escolher o app" })).toHaveCount(0);
  await expect.poll(() => page.getByAltText("Prévia da imagem do resultado").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1080);
  const waiting = page.waitForEvent("download");
  await page.getByRole("link", { name: "Baixar imagem" }).tap();
  expect((await waiting).suggestedFilename()).toMatch(/\.png$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
  await page.context().close();
});

test("falha ao gerar mostra o erro e deixa tentar de novo", async ({ browser }) => {
  const page = await open(browser);
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.toBlob = (cb) => cb(null);
  });
  await page.goto(`/partidas/${ids.completa}`);
  await button(page).click();
  await expect(page.getByText("Não deu para gerar a imagem.")).toBeVisible();
  await expect(button(page)).toBeEnabled();
  await page.context().close();
});

test("partida anulada não tem o botão, e a imagem não leva dado privado", async ({ browser }) => {
  const page = await open(browser);
  await page.goto(`/partidas/${ids.anulada}`);
  await expect(page.getByText(/Partida anulada/)).toBeVisible();
  await expect(button(page)).toHaveCount(0);
  await page.goto(`/partidas/${ids.completa}`);
  await expect(button(page)).toBeVisible();
  const html = await page.content();
  for (const p of players.slice(0, 10)) {
    expect(html).not.toContain(p.email);
    expect(html).not.toContain((p as unknown as { steamId64: string }).steamId64);
  }
  // Sem login, a página da partida continua fechada.
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(`/partidas/${ids.completa}`);
  await anon.waitForURL(/\/login/);
  await anon.context().close();
  await page.context().close();
});

test("a carta do MVP espera a pessoa rolar até ela; com menos movimento, já está lá", async ({ browser }) => {
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    const page = await open(browser, { ...devices["iPhone SE"], reducedMotion });
    await page.goto(`/partidas/${ids.completa}`);
    const bloco = page.locator("div:has(> .painel-destaque .brilho)");
    if (reducedMotion === "reduce") {
      await expect(bloco.locator("> *").first()).toHaveCSS("opacity", "1");
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    } else {
      await expect(bloco).toHaveAttribute("data-espera", "");
      await expect(bloco.locator("> *").first()).toHaveCSS("opacity", "0");
      await bloco.scrollIntoViewIfNeeded();
      await page.mouse.wheel(0, 400);
      await expect(bloco).not.toHaveAttribute("data-espera");
      await expect(bloco.locator("> *").first()).toHaveCSS("opacity", "1");
    }
    await page.context().close();
  }
});
