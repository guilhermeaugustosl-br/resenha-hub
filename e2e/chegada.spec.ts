import { expect, test, type Page } from "@playwright/test";

// Página inicial de quem ainda não entrou: a demonstração, os cartões e o caminho até o pedido de acesso.
const semRolagem = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const demo = (p: Page) => p.getByRole("region", { name: "Simule um mix aqui mesmo" });
// O menu do topo chega antes do conteúdo: sem esperar, o clique cai num trecho ainda escondido.
const abriu = (p: Page) => expect(p.getByRole("region", { name: "Antes de você perguntar" })).toBeVisible();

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

test("computador: o menu do topo rola até o trecho, marca onde a pessoa está e leva o foco junto", async ({ page }) => {
  await page.goto("/");
  await abriu(page);
  const menu = page.getByRole("navigation", { name: "Nesta página" });
  const topo = (id: string) => page.evaluate((i) => Math.round(document.getElementById(i)!.getBoundingClientRect().top), id);
  for (const [nome, id] of [["Dúvidas", "duvidas"], ["Como funciona", "detalhes"]]) {
    await menu.getByRole("link", { name: nome }).click();
    // Desliza: logo depois do clique ainda está no caminho.
    expect(Math.abs((await topo(id)) - 104)).toBeGreaterThan(200);
    await expect.poll(async () => Math.abs((await topo(id)) - 104), { message: nome }).toBeLessThan(6);
    await expect(menu.locator("[aria-current=location]")).toHaveText(nome);
    await expect(page.locator(`#${id}`)).toBeFocused();
  }
  // Fora da página de chegada o menu não aparece.
  await page.goto("/pedir-acesso");
  await expect(menu).toHaveCount(0);
});

test("a rolagem abre a comparação, a pergunta abre com movimento e a vaga enche no botão", async ({ page }) => {
  await page.goto("/");
  const recorte = page.locator(".varre").first();
  await expect(recorte).toHaveCSS("clip-path", "inset(0px 100% 0px 0px)");
  await page.locator("#t-detalhes").evaluate((el) => el.scrollIntoView());
  await expect(recorte).toHaveCSS("clip-path", "none");
  // As metades do lema vêm de fora: em tela média não podem criar rolagem para o lado.
  for (const width of [768, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    for (const y of [2200, 2600, 3000, 3400]) {
      await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px em ${y}`).toBeLessThanOrEqual(0);
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  const resposta = page.getByText("TeamSpeak, para a call com o time");
  await page.getByText("O que eu preciso para jogar?").click();
  await expect(resposta).toBeVisible();
  await page.getByText("O que eu preciso para jogar?").click();
  await expect(resposta).toBeHidden();
  const vaga = page.locator(".convite-vaga");
  await expect(vaga).toHaveCSS("transform", "matrix(1, 0, 0, 0, 0, 0)");
  // A pergunta fechando ainda puxa o botão para cima: aponta de novo até ele parar.
  await expect(async () => {
    await page.mouse.move(0, 0);
    await page.locator("#convite").getByRole("link", { name: "Pedir acesso" }).hover();
    await expect(vaga).toHaveCSS("transform", "none", { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
});

test("com menos movimento nada anda sozinho e tudo está no lugar", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce", locale: "pt-BR" });
  const page = await ctx.newPage();
  await page.goto("/");
  const pronta = () => page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty).filter((n) => n.startsWith("rh-") || n === "transform"));
  expect(await pronta()).toEqual([]);
  await expect(page.locator(".varre").first()).toHaveCSS("clip-path", "none");
  await page.mouse.move(300, 300);
  await abriu(page);
  await page.getByRole("navigation", { name: "Nesta página" }).getByRole("link", { name: "Dúvidas" }).click();
  await expect(page.locator("#duvidas")).toBeInViewport();
  expect(await pronta()).toEqual([]);
  expect(await page.locator(".cartaz-mira").evaluate((el) => getComputedStyle(el).translate)).toBe("0px");
  await ctx.close();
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
