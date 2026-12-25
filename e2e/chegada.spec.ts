import { expect, test, type Page } from "@playwright/test";

// Página inicial de quem ainda não entrou: a demonstração, os cartões e o caminho até o pedido de acesso.
const semRolagem = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const demo = (p: Page) => p.getByRole("region", { name: "Jogue uma noite de mix aqui mesmo" });

test("visitante joga a demonstração só com o teclado e chega ao pedido de acesso", async ({ page }) => {
  await page.goto("/");
  const d = demo(page);
  const aperta = async (nome: string | RegExp) => {
    await d.getByRole("button", { name: nome }).first().focus();
    await page.keyboard.press("Enter");
  };
  await expect(d.getByText("9 de 10 confirmados")).toBeVisible();
  await aperta("Pegar a última vaga");
  await expect(d.getByText("Fechou! 10 de 10")).toBeVisible();
  await aperta("Montar os times");
  // O botão some com a etapa: o foco vai para o título, e não para o começo da página.
  await expect(d.getByRole("heading", { name: "Times equilibrados" })).toBeFocused();
  await expect(d.getByRole("listitem").filter({ hasText: /^Você/ })).toHaveCount(1);
  await aperta("Sortear de novo");
  await aperta("Ir para o veto");
  for (const restam of [6, 4, 2]) {
    await expect(d.getByRole("heading", { name: "Sua vez: tire um mapa" })).toBeVisible();
    await expect(d.getByRole("button", { name: /^Banir / })).toHaveCount(restam);
    await aperta(/^Banir /);
  }
  await expect(d.getByRole("button", { name: /mapa da partida/ })).toHaveCount(1);
  await aperta("Jogar a partida");
  await expect(d.getByText("+40")).toBeVisible();
  await aperta("Jogar de novo");
  await expect(d.getByText("9 de 10 confirmados")).toBeVisible();
  // Pular direto para o fim também funciona.
  await aperta("Placar");
  await d.getByRole("link", { name: "Quero jogar de verdade" }).click();
  await page.waitForURL("**/pedir-acesso");
});

test("os cartões respondem ao toque", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Derrota" }).click();
  await page.getByRole("slider", { name: /Seu Rating/ }).fill("0.5");
  await expect(page.getByText("965 RP")).toBeVisible();
  await page.getByRole("button", { name: "20h, 9 de 10 jogadores" }).click();
  await expect(page.getByText("Fechou 10 às 20h!")).toBeVisible();
  await page.getByRole("button", { name: "Zebra" }).click();
  await expect(page.getByText("Venceu com menos de 40% de chance prevista.")).toBeVisible();
  await page.getByRole("button", { name: "U, União" }).click();
  await expect(page.getByText("gente que conhece pelo nick")).toBeVisible();
  await page.getByText("O que eu preciso para jogar?").click();
  await expect(page.getByText("TeamSpeak, para a call com o time")).toBeVisible();
});

test("no celular cabe na tela, o botão acompanha a leitura e o vídeo para fora da abertura", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, locale: "pt-BR" });
  const page = await ctx.newPage();
  const clipes: string[] = [];
  page.on("request", (r) => r.url().endsWith(".mp4") && clipes.push(new URL(r.url()).pathname));
  await page.goto("/");
  await expect(page.locator(".cena[data-entrou]").first()).toBeAttached();
  expect(await semRolagem(page)).toBe(true);
  // A barra fica inerte (fora do teclado e da leitura) enquanto a abertura mostra o mesmo botão.
  const guardada = page.locator("[inert]").getByRole("link", { name: "Pedir acesso", includeHidden: true });
  await expect(guardada).toHaveCount(1);
  await page.evaluate(() => document.getElementById("t-detalhes")!.scrollIntoView());
  await expect(guardada).toHaveCount(0);
  const antes = new Set(clipes).size;
  await page.waitForTimeout(7_000);
  expect(new Set(clipes).size).toBe(antes);
  // Todo botão da página tem pelo menos 44 px de altura.
  const baixos = await page.locator("main button, main a, main summary, main input").evaluateAll((els) =>
    els.filter((e) => e.getClientRects().length && (e as HTMLElement).offsetHeight < 44).map((e) => e.textContent),
  );
  expect(baixos).toEqual([]);
  await ctx.close();
});
