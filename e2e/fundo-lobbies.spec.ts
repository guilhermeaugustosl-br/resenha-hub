import { existsSync } from "node:fs";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import { FUNDOS, clipeDaCena, fundoDoMapa } from "../src/app/lobbies/fundos";
import { E2E_PASSWORD } from "./support/db.mjs";
import { players } from "./support/flow";

// Cenários de mapa que se revezam atrás de /lobbies (src/app/lobbies/fundo-mapas.tsx).

async function open(
  browser: Browser,
  opts: Parameters<Browser["newContext"]>[0],
  prepara?: (page: Page) => Promise<unknown>,
  rota = "/lobbies",
) {
  const page = await (await browser.newContext({ locale: "pt-BR", ...opts })).newPage();
  await page.goto("/login");
  await page.getByLabel("E-mail", { exact: true }).fill(players[0].email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await prepara?.(page);
  const baixados: string[] = [];
  page.on("request", (r) => {
    const m = new URL(r.url()).pathname.match(/^\/maps\/fundo\/(.+)$/);
    if (m && !baixados.includes(m[1])) baixados.push(m[1]);
  });
  // A aba abre escondida, então o rodízio espera: a demora para carregar não entra na conta.
  await page.clock.install();
  await page.addInitScript(() => Object.defineProperty(document, "hidden", { configurable: true, get: () => true }));
  await page.goto(rota);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect.poll(() => baixados.length).toBe(1);
  await page.waitForLoadState("networkidle");
  // Daqui em diante o relógio só anda com runFor.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
  await esconde(page, false);
  return { page, baixados };
}

/** Deixa a aba escondida (ou de volta), como o navegador faz ao trocar de aba. */
const esconde = (page: Awaited<ReturnType<typeof open>>["page"], hidden: boolean) =>
  page.evaluate((h) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

test("todo cenário tem os dois recortes, os dois clipes e os dois quadros de início", () => {
  for (const m of FUNDOS) {
    const [foto, inicio] = [fundoDoMapa(m), fundoDoMapa(`${m}-inicio`)];
    for (const url of [foto.largo, foto.emPe, inicio.largo, inicio.emPe, clipeDaCena(m, false), clipeDaCena(m, true)])
      expect(existsSync(`public${url}`), url).toBe(true);
  }
});

test("troca de cenário baixando só o próximo, sem mexer na página", async ({ browser }) => {
  for (const [opts, recorte] of [
    [{ viewport: { width: 1920, height: 1080 } }, /^(?!.*-em-pe)[a-z0-9-]+\.(webp|mp4)$/],
    [devices["Pixel 7"], /-em-pe\.(webp|mp4)$/],
  ] as const) {
    const { page, baixados } = await open(browser, opts);
    const cenas = page.getByTestId("cenarios").locator(".cena");
    const titulo = page.getByRole("heading", { name: "Lobbies", level: 1 });
    const antes = await titulo.boundingBox();

    // Abre no primeiro quadro e já anda: o clipe da mesma cena entra sem esperar.
    expect(baixados).toHaveLength(1);
    await page.clock.runFor(100);
    await expect(cenas).toHaveCSS("opacity", "1");
    expect(baixados[1]?.replace(".mp4", "")).toBe(baixados[0].replace("-inicio", "").replace(".webp", ""));
    // O próximo só chega três segundos antes da vez dele, escondido.
    await page.clock.runFor(2_500);
    expect(baixados).toHaveLength(2);
    // Mais três voltas: nunca passa de duas cenas na página.
    for (let i = 3; i <= 5; i++) {
      await page.clock.runFor(i === 3 ? 550 : 3_050);
      await expect.poll(() => baixados.length).toBe(i);
      await expect(cenas).toHaveCount(2);
      await expect(cenas.last()).toHaveCSS("opacity", "0");
      await page.clock.runFor(3_050);
      await expect(cenas.last()).toHaveCSS("opacity", "1");
    }
    for (const b of baixados) expect(b).toMatch(recorte);
    expect(await titulo.boundingBox()).toEqual(antes);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // Outra página não leva os cenários junto.
    await page.goto("/ranking");
    await expect(cenas).toHaveCount(0);
    await page.context().close();
  }
});

test("clipe que não toca dá lugar à foto, e o resto da visita segue com fotos", async ({ browser }) => {
  const { page, baixados } = await open(browser, { viewport: { width: 1280, height: 720 } }, (p) =>
    p.route("**/maps/fundo/*.mp4", (r) => r.abort()),
  );
  const ultima = page.getByTestId("cenarios").locator(".cena").last();
  for (let i = 0; i < 4; i++) {
    await page.clock.runFor(i ? 3_100 : 40);
    await expect(ultima).toBeAttached();
    const mapa = await ultima.getAttribute("data-mapa");
    await expect(ultima).not.toHaveAttribute("data-entrou");
    // Passo a passo: o clipe falha, a foto é pedida e entra logo depois.
    await expect(async () => {
      await page.clock.runFor(500);
      await expect(ultima).toHaveAttribute("data-entrou", { timeout: 200 });
    }).toPass();
    await expect(ultima).toHaveAttribute("data-mapa", mapa!);
    await expect(ultima.locator("img")).toHaveCount(1);
  }
  expect(baixados.filter((b) => b.endsWith(".mp4"))).toHaveLength(1);
  await page.context().close();
});

test("aba escondida pausa o rodízio, e volta de onde parou", async ({ browser }) => {
  const { page, baixados } = await open(browser, { viewport: { width: 1280, height: 720 } });
  await esconde(page, true);
  await page.clock.runFor(120_000);
  expect(baixados).toHaveLength(1);
  await esconde(page, false);
  await page.clock.runFor(100);
  await expect.poll(() => baixados.length).toBe(2);
  await page.context().close();
});

test("quem pede menos movimento fica com um cenário parado", async ({ browser }) => {
  const { page, baixados } = await open(browser, { reducedMotion: "reduce" });
  await page.clock.runFor(120_000);
  expect(baixados).toHaveLength(1);
  await expect(page.getByTestId("cenarios")).toHaveCount(0);
  await page.context().close();
});

test("a sala do lobby tem os cenários, e para durante o veto", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const [{ id: criador }] = await sql`select id from players where role in ('organizer', 'admin') limit 1`;
  const [{ id }] = await sql`insert into lobbies (created_by) values (${criador}) returning id`;
  const { page } = await open(browser, { viewport: { width: 1280, height: 720 } }, undefined, `/lobbies/${id}`);
  const cenas = page.getByTestId("cenarios").locator(".cena");
  await page.clock.runFor(100);
  await expect(cenas.last()).toHaveAttribute("data-entrou", "true");
  await sql`update lobbies set status = 'veto' where id = ${id}`;
  // Navegador novo, com o relógio de verdade: com ele parado, a página não sai do "Carregando".
  const storageState = await page.context().storageState();
  const noVeto = await (await browser.newContext({ locale: "pt-BR", storageState })).newPage();
  await noVeto.goto(`/lobbies/${id}`);
  await expect(noVeto.locator(".ambiente")).toBeVisible();
  await expect(noVeto.locator(".ambiente-mapas")).toHaveCount(0);
  await sql`delete from lobbies where id = ${id}`;
  await sql.end();
  await noVeto.context().close();
  await page.context().close();
});

test("quem ainda não entrou vê o vídeo atrás do login, da senha esquecida e do convite", async ({ browser }) => {
  const page = await (await browser.newContext({ locale: "pt-BR", ...devices["Pixel 7"] })).newPage();
  for (const rota of ["/login", "/esqueci-senha", "/convite/nao-existe"]) {
    await page.goto(rota);
    // O clipe toca sem sessão: o proxy não pode mandar /maps/fundo para o login.
    await expect(page.locator(".cena[data-entrou] video").first(), rota).toBeAttached();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("img", { name: /RØGUE/ }), rota).toBeVisible();
  }
  // A página inicial de quem não entrou: o boneco com a tag e o que cada letra quer dizer.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /RØGUE, Resenha CS2/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "O que é ser RØGUE" }).getByRole("listitem")).toHaveCount(5);
  await page.context().close();
});
