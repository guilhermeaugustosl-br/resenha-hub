import { expect, type Browser, type Page } from "@playwright/test";
import { E2E_PASSWORD, PLAYERS } from "./db.mjs";

export type Player = { nick: string; email: string; role: string };
export const players = PLAYERS as Player[];

/** Abre um navegador separado (cookies próprios) e entra pela tela de login. */
export async function login(browser: Browser, p: Player): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("E-mail", { exact: true }).fill(p.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  return page;
}

/** Organizador cria o lobby pela tela e devolve o endereço dele. */
export async function createLobby(org: Page, format: "bo1" | "bo3", opts: { practice?: boolean } = {}) {
  await org.goto("/lobbies/novo");
  await org.getByLabel("Formato").selectOption(format);
  if (opts.practice) await org.getByLabel(/Partida de treino/).check();
  await org.getByRole("button", { name: "Criar lobby" }).click();
  await org.waitForURL(/\/lobbies\/[0-9a-f-]{36}$/);
  return new URL(org.url()).pathname;
}

/** Cada jogador entra no lobby pela própria sessão. */
export async function fillLobby(pages: Page[], lobbyPath: string) {
  for (const page of pages) {
    await page.goto(lobbyPath);
    await page.getByRole("button", { name: "Entrar no lobby" }).click();
    await expect(page.getByRole("button", { name: "Sair do lobby" })).toBeVisible();
  }
}

/** Joga o veto clicando como o capitão da vez, até sobrar o(s) mapa(s). */
export async function playVeto(
  org: Page,
  pageOf: (nick: string) => Page,
  lobbyPath: string,
) {
  for (let step = 0; step < 12; step++) {
    await org.goto(lobbyPath);
    const done = org.getByRole("heading", { name: "Mapas da partida" });
    const turnText = org.getByText(/^Vez do Time /);
    await expect(done.or(turnText)).toBeVisible();
    if (await done.isVisible()) return;
    const turn = await turnText.textContent();
    const nick = turn!.match(/^Vez do Time (\S+?):/)![1];
    const cap = pageOf(nick);
    await cap.goto(lobbyPath);
    await expect(cap.getByText(turn!)).toBeVisible();
    const action = cap
      .getByRole("button", { name: /^(Banir|Escolher) / })
      .or(cap.getByRole("button", { name: "Começar de CT" }))
      .first();
    await action.click();
    // Espera o passo ser gravado (o texto da vez muda).
    await expect(cap.getByText(turn!, { exact: true })).toHaveCount(0);
  }
  throw new Error("o veto não terminou");
}

/**
 * Quem abriu o lobby escolhe os 2 capitães e monta os times. Sem nomes,
 * pega os dois primeiros da lista.
 */
export async function montarTimes(org: Page, cap1?: string, cap2?: string) {
  const pick = (label: string, nick?: string) =>
    nick
      ? org.getByLabel(label).selectOption({ label: nick })
      : org.getByLabel(label).selectOption({ index: label.endsWith("1") ? 1 : 2 });
  await pick("Capitão 1", cap1);
  await pick("Capitão 2", cap2);
  await org.getByRole("button", { name: "Montar times" }).click();
  await expect(org.getByRole("heading", { name: "Times" })).toBeVisible();
}

/** Guarda, desde a abertura da página, os jogadores cuja foto voou na Draft Room. */
export async function recordFlights(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { voos: seen });
    new MutationObserver((changes) => {
      for (const c of changes)
        for (const n of c.addedNodes) if (n instanceof HTMLElement && n.dataset.voo) seen.push(n.dataset.voo);
    }).observe(document, { childList: true, subtree: true });
  });
}
export const flights = (page: Page) => page.evaluate(() => (window as unknown as { voos: string[] }).voos);
