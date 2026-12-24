import { devices, expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { E2E_PASSWORD } from "./support/db.mjs";
import { createLobby, fillLobby, login, players } from "./support/flow";

// Minhas funções (perfil) + card flutuante de stats na lobby (mouse, teclado e toque).
// Roda depois dos fluxos de partida (ordem alfabética, 1 worker): as partidas
// deles não têm stats do servidor; aqui gravamos 3 partidas com stats no banco.
test.describe.configure({ mode: "serial" });

const [org, bala, cacau, dentinho] = players;
const kiko = players.find((p) => p.nick === "Kiko")!;
const pages = new Map<string, Page>();
const db = () => postgres(process.env.DATABASE_URL!, { max: 1 });
let lobby = "";
async function rolesInDb(nick: string) {
  const sql = db();
  try {
    const [r] = await sql`select cs_role_main, cs_role_alt from players where nickname = ${nick}`;
    return { main: r.cs_role_main, alt: r.cs_role_alt };
  } finally {
    await sql.end();
  }
}

/** Partida válida encerrada, com stats do MatchZy para dois jogadores. */
async function seedMatch(
  sql: postgres.Sql,
  a: { nick: string; kills: number; deaths: number; damage: number; hs: number },
  b: { nick: string; kills: number; deaths: number; damage: number; hs: number } | null,
) {
  const [{ id: orgId }] = await sql`select id from players where nickname = ${org.nick}`;
  const [l] = await sql`insert into lobbies (created_by, format, status) values (${orgId}, 'bo1', 'finished') returning id`;
  const [m] = await sql`insert into matches (lobby_id, format, winner, finished_at) values (${l.id}, 'bo1', 'A', now()) returning id`;
  const [map] = await sql`select id from maps order by name limit 1`;
  await sql`insert into match_maps (match_id, "order", map_id, score_a, score_b) values (${m.id}, 1, ${map.id}, 13, 7)`;
  for (const [team, s] of [["A", a], ["B", b]] as const) {
    if (!s) continue;
    const [p] = await sql`select id, rating_mu, rating_sigma from players where nickname = ${s.nick}`;
    await sql`insert into match_players (match_id, player_id, team, mu_before, sigma_before)
      values (${m.id}, ${p.id}, ${team}, ${p.rating_mu}, ${p.rating_sigma})`;
    await sql`insert into match_player_map_stats (match_id, map_order, player_id, kills, deaths, damage, headshot_kills, rounds_played)
      values (${m.id}, 1, ${p.id}, ${s.kills}, ${s.deaths}, ${s.damage}, ${s.hs}, 20)`;
  }
}

test.beforeAll(async ({ browser }) => {
  for (const p of [org, bala, cacau, dentinho, kiko]) pages.set(p.nick, await login(browser, p));
  const sql = db();
  try {
    for (let i = 0; i < 3; i++)
      await seedMatch(
        sql,
        { nick: bala.nick, kills: 30, deaths: 20, damage: 1800, hs: 15 },
        { nick: cacau.nick, kills: 10, deaths: 20, damage: 1000, hs: 2 },
      );
    // Só 1 partida com stats: amostra pequena.
    await seedMatch(sql, { nick: dentinho.nick, kills: 25, deaths: 10, damage: 2000, hs: 10 }, null);
    await sql`update players set cs_role_main = 'igl', cs_role_alt = null where nickname = ${cacau.nick}`;
  } finally {
    await sql.end();
  }
});
test.afterAll(async () => {
  for (const p of pages.values()) await p.context().close();
});

test("Minhas funções: escolher, salvar, alterar e limpar", async () => {
  const page = pages.get(bala.nick)!;
  await page.goto("/perfil");
  await expect(page.getByRole("heading", { name: "Minhas funções" })).toBeVisible();
  // Secundária só depois da principal.
  await expect(page.getByLabel(/Função secundária/)).toBeDisabled();
  await page.getByLabel(/^AWPer/).check();
  await page.getByLabel(/Função secundária/).selectOption({ label: "Support — Suporte tático e uso de utilitárias." });
  await page.getByRole("button", { name: "Salvar funções" }).click();
  await expect(page.getByText("Funções salvas.")).toBeVisible();
  await expect.poll(() => rolesInDb(bala.nick)).toEqual({ main: "awper", alt: "support" });
  await page.reload();
  await expect(page.getByLabel(/^AWPer/)).toBeChecked();
  await expect(page.getByLabel(/Função secundária/)).toHaveValue("support");
  // A principal não aparece como opção de secundária.
  await expect(page.getByLabel(/Função secundária/).locator("option", { hasText: /^AWPer/ })).toHaveCount(0);

  // Alterar depois: Entry sem secundária, e voltar para AWPer / Support.
  await page.getByLabel(/^Entry Fragger/).check();
  await page.getByLabel(/Função secundária/).selectOption("");
  await page.getByRole("button", { name: "Salvar funções" }).click();
  await expect.poll(() => rolesInDb(bala.nick)).toEqual({ main: "entry", alt: null });
  await page.getByLabel(/^AWPer/).check();
  await page.getByLabel(/Função secundária/).selectOption("support");
  await page.getByRole("button", { name: "Salvar funções" }).click();
  await expect.poll(() => rolesInDb(bala.nick)).toEqual({ main: "awper", alt: "support" });

  // Limpar tudo e voltar (a ação aceita "sem função").
  await page.getByRole("button", { name: "Limpar minhas funções" }).click();
  await page.getByRole("button", { name: "Salvar funções" }).click();
  await expect.poll(() => rolesInDb(bala.nick)).toEqual({ main: null, alt: null });
  await page.getByLabel(/^AWPer/).check();
  await page.getByLabel(/Função secundária/).selectOption("support");
  await page.getByRole("button", { name: "Salvar funções" }).click();
  await expect.poll(() => rolesInDb(bala.nick)).toEqual({ main: "awper", alt: "support" });

  // O perfil público mostra as funções.
  await page.getByRole("link", { name: "Ver minhas estatísticas e histórico" }).click();
  await expect(page.locator("h1", { hasText: bala.nick })).toBeVisible();
  await expect(page.locator('[title^="Função principal: AWPer · secundária: Support"]')).toBeVisible();
});

test("lobby: funções e card de stats pelo mouse e teclado", async () => {
  const o = pages.get(org.nick)!;
  lobby = await createLobby(o, "bo1");
  await fillLobby([bala, cacau, dentinho, kiko].map((p) => pages.get(p.nick)!), lobby);
  await o.goto(lobby);

  const row = (nick: string) => o.locator("li", { has: o.getByRole("button", { name: `Ver stats de ${nick}` }) });
  await expect(row(bala.nick)).toContainText("AWPer");
  await expect(row(bala.nick)).toContainText("Support");
  await expect(row(cacau.nick)).toContainText("IGL");

  // Mouse em cima: abre suave, sem clicar.
  const card = o.getByRole("dialog", { name: `Stats de ${bala.nick}` });
  await row(bala.nick).getByText(bala.nick, { exact: true }).hover();
  await expect(card).toBeVisible();
  await expect(card).toContainText("AWPer");
  // Linha em destaque e as outras apagadas enquanto o card está aberto.
  await expect(row(bala.nick)).toHaveAttribute("data-stats-active", "");
  await expect(row(cacau.nick)).toHaveCSS("opacity", "0.35");
  await expect(row(bala.nick)).toHaveCSS("opacity", "1");
  const kd = card.locator('[data-metric="K/D"]');
  await expect(kd).toContainText("1,50");
  await expect(kd.locator("div").nth(1)).toHaveClass(/text-emerald-400/);
  await expect(card).toContainText("90,0"); // ADR
  await expect(card).toContainText("50,0%"); // HS%
  // Continua aberto com o mouse no próprio card; some ao sair dos dois.
  await card.hover();
  await o.waitForTimeout(400);
  await expect(card).toBeVisible();
  await o.mouse.move(2, 2);
  await expect(card).toBeHidden();
  await expect(row(cacau.nick)).toHaveCSS("opacity", "1");

  // K/D abaixo de 1 em vermelho; abre pelo teclado (Enter) e fecha com Esc.
  const btn = o.getByRole("button", { name: `Ver stats de ${cacau.nick}` });
  await btn.focus();
  await o.keyboard.press("Enter");
  const cc = o.getByRole("dialog", { name: `Stats de ${cacau.nick}` });
  await expect(cc).toBeVisible();
  const ckd = cc.locator('[data-metric="K/D"]');
  await expect(ckd).toContainText("0,50");
  await expect(ckd.locator("div").nth(1)).toHaveClass(/text-red-400/);
  await o.keyboard.press("Escape");
  await expect(cc).toBeHidden();
  await expect(btn).toBeFocused();

  // Amostra pequena: valor em cinza e aviso.
  await o.getByRole("button", { name: `Ver stats de ${dentinho.nick}` }).click();
  const dc = o.getByRole("dialog", { name: `Stats de ${dentinho.nick}` });
  await expect(dc).toContainText("Amostra pequena");
  await expect(dc.locator('[data-metric="K/D"] div').nth(1)).toHaveClass(/text-zinc-500/);
  await o.keyboard.press("Escape");

  // Sem partidas: nada inventado.
  await o.getByRole("button", { name: `Ver stats de ${kiko.nick}` }).click();
  const kc = o.getByRole("dialog", { name: `Stats de ${kiko.nick}` });
  await expect(kc).toContainText("Ainda sem partidas válidas.");
  await expect(kc).toContainText("não informada");
  await expect(kc.locator('[data-metric="K/D"]')).toContainText("–");
  await o.screenshot({ path: "test-results/stats-lobby-card.png" });
  await o.keyboard.press("Escape");

  // "remover" pede confirmação numa janela por cima; Cancelar não remove ninguém.
  await o.getByRole("button", { name: `Remover ${kiko.nick} da lobby` }).click();
  const confirm = o.getByRole("dialog", { name: `Remover ${kiko.nick}?` });
  await expect(confirm).toBeVisible();
  await o.screenshot({ path: "test-results/remover-confirmacao.png" });
  await confirm.getByRole("button", { name: "Cancelar" }).click();
  await expect(confirm).toBeHidden();
  await o.reload();
  await expect(row(kiko.nick)).toBeVisible();
  await o.getByRole("button", { name: `Remover ${kiko.nick} da lobby` }).click();
  await o.getByRole("dialog", { name: `Remover ${kiko.nick}?` }).getByRole("button", { name: "Sim, remover" }).click();
  await expect(row(kiko.nick)).toHaveCount(0);

  // Mesmos números no perfil.
  await o.goto(`/jogadores/${(await (async () => {
    const sql = db();
    try {
      return (await sql`select id from players where nickname = ${bala.nick}`)[0].id;
    } finally {
      await sql.end();
    }
  })())}`);
  await expect(o.getByText("1,50", { exact: true })).toBeVisible();
  await expect(o.getByText("90,0", { exact: true })).toBeVisible();
  await expect(o.getByText("50,0%", { exact: true })).toBeVisible();
});

test("celular: card abre e fecha pelo toque", async ({ browser }) => {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], locale: "pt-BR" });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("E-mail", { exact: true }).fill(cacau.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await page.goto(lobby);
  await page.getByRole("button", { name: `Ver stats de ${bala.nick}` }).tap();
  const card = page.getByRole("dialog", { name: `Stats de ${bala.nick}` });
  await expect(card).toBeVisible();
  const box = (await card.boundingBox())!;
  const vw = page.viewportSize()!.width;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vw);
  await page.screenshot({ path: "test-results/stats-lobby-celular.png" });
  await page.locator("h1").tap();
  await expect(card).toBeHidden();
  await ctx.close();
});

// A tabela de partidas rola dentro do próprio quadro; a página não pode ficar
// mais larga que a tela (o menu de baixo some e tudo abre encolhido).
test("celular: perfil com partidas cabe na largura da tela", async ({ browser }) => {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], locale: "pt-BR" });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("E-mail", { exact: true }).fill(cacau.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  const sql = db();
  const [{ id }] = await sql`select id from players where nickname = ${bala.nick}`;
  await sql.end();
  const vw = page.viewportSize()!.width;
  for (const path of [`/jogadores/${id}`, `/jogadores/${id}/partidas`]) {
    await page.goto(path);
    await expect(page.getByRole("columnheader", { name: "Ações" })).toBeAttached();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(vw);
  }
  await ctx.close();
});
