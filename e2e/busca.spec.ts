import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import { E2E_PASSWORD } from "./support/db.mjs";
import { players, type Player } from "./support/flow";

// Busca rápida do cabeçalho: janela no computador, tela cheia no celular.
// As partidas são criadas direto no banco e apagadas no fim, para não mexer nos
// números que os outros testes conferem.
test.describe.configure({ mode: "serial", timeout: 60_000 });
test.use({ actionTimeout: 10_000 });

const db = () => postgres(process.env.DATABASE_URL!, { max: 1 });
const lobbies: string[] = [];
const [org, bala] = players;
const matches: Record<string, string> = {};

async function seed(sql: postgres.Sql, map: string, a: number, b: number, finishedAt: string) {
  const squad = await sql`select id from players where nickname in ${sql(players.slice(1).map((p) => p.nick))} order by nickname`;
  const [l] = await sql`insert into lobbies (created_by, status, practice) values (${squad[0].id}, 'finished', true) returning id`;
  lobbies.push(l.id);
  const [m] = await sql`
    insert into matches (lobby_id, format, winner, finished_at, practice, captain_a, captain_b)
    values (${l.id}, 'bo1', ${a > b ? "A" : "B"}, ${finishedAt}, true, ${squad[0].id}, ${squad[5].id}) returning id`;
  await sql`insert into match_maps (match_id, "order", map_id, score_a, score_b) select ${m.id}, 1, id, ${a}, ${b} from maps where slug = ${map}`;
  for (const [i, p] of squad.entries())
    await sql`insert into match_players (match_id, player_id, team, mu_before, sigma_before) values (${m.id}, ${p.id}, ${i < 5 ? "A" : "B"}, 25, 8)`;
  return m.id as string;
}

test.beforeAll(async () => {
  const sql = db();
  try {
    matches.mirage = await seed(sql, "de_mirage", 13, 9, "2025-03-21T23:00:00Z");
    matches.nuke = await seed(sql, "de_nuke", 8, 13, "2025-04-02T23:00:00Z");
    await sql`insert into players (nickname, is_test) values ('BalaDeTeste', true)`;
  } finally {
    await sql.end();
  }
});
test.afterAll(async () => {
  const sql = db();
  await sql`delete from matches where lobby_id in ${sql(lobbies)}`;
  await sql`delete from lobbies where id in ${sql(lobbies)}`;
  await sql`delete from players where nickname = 'BalaDeTeste'`;
  await sql.end();
});

async function open(browser: Browser, who: Player, options: Parameters<Browser["newContext"]>[0] = {}) {
  const page = await (await browser.newContext({ locale: "pt-BR", ...options })).newPage();
  await page.goto("/login");
  await page.getByLabel("E-mail", { exact: true }).fill(who.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  return page;
}

const dialog = (page: Page) => page.getByRole("dialog", { name: "Busca rápida" });
const field = (page: Page) => page.getByRole("combobox", { name: "Buscar jogador, partida ou página" });
const group = (page: Page, name: string) => dialog(page).getByRole("group", { name });
/** Abre pelo atalho. Logo após o login a página pode ainda não estar ouvindo o teclado: repete. */
const openByKeys = (page: Page, keys = "Control+k") =>
  expect(async () => {
    if (!(await dialog(page).isVisible())) await page.keyboard.press(keys);
    await expect(field(page)).toBeFocused({ timeout: 500 });
  }).toPass({ timeout: 15_000 });
const chosen = (page: Page) => dialog(page).getByRole("option", { selected: true });

test("atalho abre e fecha; Esc e clique fora fecham e devolvem o foco", async ({ browser }) => {
  const page = await open(browser, bala);
  const button = page.getByRole("banner").getByRole("button", { name: "Buscar" });
  await button.click();
  await expect(field(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(button).toBeFocused();

  for (const keys of ["Control+k", "Meta+k"]) {
    await openByKeys(page, keys);
    await page.keyboard.press(keys);
    await expect(dialog(page)).toBeHidden();
  }

  await openByKeys(page);
  // Clique dentro da janela não fecha.
  await dialog(page).getByText("Ir para").click();
  await expect(dialog(page)).toBeVisible();
  await page.mouse.click(10, 400);
  await expect(dialog(page)).toBeHidden();
  await page.context().close();
});

test("busca enquanto digita, com uma consulta só, e o teclado abre o perfil", async ({ browser }) => {
  const page = await open(browser, bala);
  const asked: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname === "/api/busca") asked.push(u.searchParams.get("q")!);
  });
  await openByKeys(page);
  await field(page).pressSequentially("denti", { delay: 40 });
  const hit = group(page, "Jogadores").getByRole("option", { name: /Dentinho/ });
  await expect(hit).toBeVisible();
  await expect(hit.locator("mark")).toHaveText("Denti");
  await expect(group(page, "Partidas").getByRole("option")).toHaveCount(2);
  expect(asked).toEqual(["denti"]);

  // O que já foi buscado não consulta de novo.
  await page.keyboard.press("Backspace");
  await expect.poll(() => asked).toEqual(["denti", "dent"]);
  await page.keyboard.type("i");
  await expect(hit).toBeVisible();
  await page.waitForTimeout(400);
  expect(asked).toHaveLength(2);

  // Setas dão a volta; o foco não sai do campo.
  await expect(chosen(page)).toHaveText(/Dentinho/);
  await page.keyboard.press("ArrowDown");
  await expect(chosen(page)).toHaveText(/Nuke/);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(chosen(page)).toHaveText(/Mirage/);
  await page.keyboard.press("ArrowDown");
  await expect(field(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/jogadores\/[0-9a-f-]{36}$/);
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Dentinho" })).toBeVisible();
  await page.context().close();
});

test("partidas por mapa, time, participante, data e placar", async ({ browser }) => {
  const page = await open(browser, bala);
  await openByKeys(page);
  const found = group(page, "Partidas").getByRole("option");
  for (const [q, count, text] of [
    ["mirage", 1, /Time Bala.*Mirage.*13:9/],
    ["time bala x time gordo", 2, /Nuke/],
    ["hulk nuke", 1, /Com Hulk/],
    ["21/03/2025", 1, /Mirage.*21\/03\/2025/],
    ["8x13", 1, /Nuke/],
  ] as const) {
    await field(page).fill(q);
    await expect(found, q).toHaveCount(count);
    await expect(found.first(), q).toContainText(text);
  }
  await found.first().click();
  await page.waitForURL(`/partidas/${matches.nuke}`);
  await expect(dialog(page)).toBeHidden();
  await page.context().close();
});

test("sem resultado, jogador de teste fora e falha com nova tentativa", async ({ browser }) => {
  const page = await open(browser, bala);
  await openByKeys(page);
  await field(page).fill("baladeteste");
  await expect(dialog(page).getByText("Nada encontrado para “baladeteste”.")).toBeVisible();
  await expect(dialog(page).getByRole("option")).toHaveCount(0);

  await page.route("**/api/busca?*", (r) => r.abort());
  await field(page).fill("cacau");
  await expect(dialog(page).getByText(/Não deu para buscar/)).toBeVisible();
  // As páginas não dependem do servidor.
  await field(page).fill("ranking");
  await expect(group(page, "Páginas").getByRole("option", { name: /Ranking/ })).toBeVisible();
  await expect(dialog(page).getByText(/Não deu para buscar/)).toBeVisible();
  await page.unroute("**/api/busca?*");
  await dialog(page).getByRole("button", { name: "Tentar de novo" }).click();
  await expect(dialog(page).getByText(/Não deu para buscar/)).toHaveCount(0);

  await page.route("**/api/busca?*", async (r) => {
    await new Promise((ok) => setTimeout(ok, 600));
    await r.continue();
  });
  await field(page).fill("espeto");
  await expect(dialog(page).getByText("Buscando…")).toBeAttached();
  await expect(group(page, "Jogadores").getByRole("option", { name: /Espeto/ })).toBeVisible();
  await expect(dialog(page).getByText("Buscando…")).toHaveCount(0);
  await page.context().close();
});

test("permissões: gerenciamento só para a organização, e a consulta exige login", async ({ browser, request }) => {
  const member = await open(browser, bala);
  await openByKeys(member);
  await expect(group(member, "Ir para").getByRole("option")).toHaveCount(9);
  await field(member).fill("gerenciamento");
  await expect(dialog(member).getByText(/Nada encontrado/)).toBeVisible();

  const res = await member.request.get("/api/busca?q=bala");
  expect(res.headers()["cache-control"]).toContain("no-store");
  const body = await res.text();
  expect(JSON.parse(body).players).toHaveLength(1);
  expect(body).not.toMatch(/7656119|@e2e|steam|email/i);
  await member.context().close();

  const admin = await open(browser, org);
  await openByKeys(admin);
  await field(admin).fill("gerenciamento");
  await expect(chosen(admin)).toHaveText(/Gerenciamento interno/);
  await admin.keyboard.press("Enter");
  await admin.waitForURL("/admin/usuarios");
  await admin.context().close();

  const anonymous = await request.get("/api/busca?q=bala", { maxRedirects: 0 });
  expect(anonymous.status()).toBe(307);
  expect(anonymous.headers().location).toContain("/login");
});

test("celular: tela cheia, toque de 44 px e nada sobra de lado", async ({ browser }) => {
  const page = await open(browser, bala, devices["Pixel 7"]);
  await page.getByRole("button", { name: "Buscar" }).tap();
  await expect(field(page)).toBeFocused();
  await page.waitForTimeout(300);
  const size = page.viewportSize()!;
  expect(await dialog(page).boundingBox()).toEqual({ x: 0, y: 0, ...size });
  await field(page).fill("bala");
  await expect(group(page, "Partidas").getByRole("option")).toHaveCount(2);
  for (const el of await dialog(page).locator("a, button, input").all()) expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  for (const width of [320, 360, 412]) {
    await page.setViewportSize({ width, height: 700 });
    const spare = await page.evaluate(() => [document.documentElement, ...document.querySelectorAll("dialog[open], dialog[open] *")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline" && getComputedStyle(e).overflowX !== "hidden").length);
    expect(spare, `sobra em ${width}`).toBe(0);
  }
  await dialog(page).getByRole("button", { name: "Fechar a busca" }).tap();
  await expect(dialog(page)).toBeHidden();

  // O "voltar" do celular não deixa a busca aberta em cima da outra página.
  await page.goto("/ranking");
  await page.goto("/agenda");
  await page.getByRole("button", { name: "Buscar" }).tap();
  await expect(dialog(page)).toBeVisible();
  await field(page).fill("mapas");
  await group(page, "Páginas").getByRole("option", { name: /Mapas/ }).tap();
  await page.waitForURL("/mapas");
  await expect(dialog(page)).toBeHidden();
  await page.context().close();
});
