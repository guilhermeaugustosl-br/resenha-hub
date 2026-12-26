import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { E2E_PASSWORD } from "./support/db.mjs";
import { createLobby, players } from "./support/flow";

// Princípios de UX que dá para medir (docs/ux.md): área de toque, tempo das
// animações, quantidade de opções no menu e "reduzir movimento".

const [org] = players;
const PAGES = ["/", "/lobbies", "/agenda", "/ranking", "/partidas", "/perfil", "/comunidade", "/avisos", "/montar-times", "/conquistas", "/admin/usuarios"];

async function open(browser: Browser, opts: Parameters<Browser["newContext"]>[0]) {
  const page = await (await browser.newContext({ locale: "pt-BR", ...opts })).newPage();
  await page.goto("/login");
  await page.getByLabel("E-mail", { exact: true }).fill(org.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  return page;
}

/** O que ainda não surgiu, ou surgiu pela metade. */
const ESCONDIDO = "[data-surgir=espera], [data-surgir=vindo]";

/** Rola até o fim para tudo surgir (`surgir.tsx`), como a pessoa faz, e volta ao topo. */
async function rolaTudo(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.8) {
      scrollTo({ top: y, behavior: "instant" });
      await new Promise((r) => setTimeout(r, 50));
    }
  });
  await expect(page.locator(ESCONDIDO)).toHaveCount(0);
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
}

/** O que se toca e responde em menos de 44 px de altura. Mede o toque de verdade, não o desenho. */
const smallTargets = (page: Page) =>
  page.evaluate(async () => {
    // Mede a página assentada: no meio da entrada (o pódio subindo), um cartão passa por cima do outro.
    const entradas = document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.allSettled(entradas.map((a) => a.finished));
    const bad: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("a[href], button, select, summary, input:not([type=hidden])")) {
      if (el.matches(":disabled") || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      // Link no meio de um texto fica na altura da linha.
      if (el.tagName === "A" && getComputedStyle(el).display === "inline") continue;
      const area = (el.closest("label") as HTMLElement | null) ?? el;
      area.scrollIntoView({ block: "center", behavior: "instant" });
      const r = area.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue; // só para leitor de tela
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const hit = (dy: number) => area.contains(document.elementFromPoint(x, y + dy));
      // Anda do centro para cima e para baixo até sair da área que responde.
      let up = 0;
      let down = 0;
      while (hit(-up - 1) && up < 44) up++;
      while (hit(down + 1) && down < 44) down++;
      if (up + down < 42) bad.push(`${el.tagName} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    return [...new Set(bad)];
  });

/** Animações de entrada que passam do limite: 300 ms cada uma, 400 ms contando a espera. */
const slowMotion = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => {
        const el = (a.effect as KeyframeEffect).target;
        const t = a.effect!.getComputedTiming();
        // `.cenarios` é o fundo de mapas dos lobbies: esmaece em 1 s de propósito e não segura ninguém.
        if (t.iterations === Infinity || el?.closest(".splash, .route-progress, .cenarios")) return false;
        return Number(t.duration) > 300 || Number(t.delay) + Number(t.duration) > 400;
      })
      .map((a) => `${(a as CSSAnimation).animationName ?? "transição"} ${JSON.stringify(a.effect!.getTiming().duration)}`),
  );

test("celular: tudo que se toca tem 44 px e as entradas são rápidas", async ({ browser }) => {
  const page = await open(browser, devices["Pixel 7"]);
  const lobby = await createLobby(page, "bo1");
  // O card de "Lobby criado" cobre um pedaço da página por alguns segundos.
  await page.getByTestId("recado").getByRole("button", { name: "Fechar" }).click();
  for (const path of [...PAGES, lobby]) {
    await page.goto(path);
    await expect(page.locator("main h1").first()).toBeVisible();
    expect.soft(await slowMotion(page), `${path}: animação lenta`).toEqual([]);
    await rolaTudo(page);
    expect.soft(await slowMotion(page), `${path}: animação lenta ao rolar`).toEqual([]);
    expect.soft(await smallTargets(page), `${path}: alvo pequeno`).toEqual([]);
  }
  await page.context().close();
});

test("computador: alvos do topo", async ({ browser }) => {
  const page = await open(browser, { viewport: { width: 1280, height: 620 } });
  // A animação de entrada não pode atrapalhar o Next a abrir a página no topo.
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await rolaTudo(page); // card que surgiu pela metade ainda não tem a área de toque inteira
  expect.soft(await smallTargets(page)).toEqual([]);
  // Hick e Miller: poucas opções à vista, e nenhum grupo com mais de 7.
  const nav = page.getByRole("navigation", { name: "Menu principal" });
  expect(await nav.locator("> a, > div > button").count()).toBeLessThanOrEqual(7);
  await nav.getByRole("button", { name: "Mais" }).click();
  for (const list of await nav.locator("ul").all()) expect(await list.locator("a").count()).toBeLessThanOrEqual(7);
  expect.soft(await smallTargets(page), "Mais aberto").toEqual([]);
  await page.keyboard.press("Escape");
  await expect(nav.getByRole("link", { name: "Temporadas" })).toHaveCount(0);
  await nav.getByRole("button", { name: "Mais" }).click();
  await nav.getByRole("link", { name: "Temporadas" }).click();
  await page.waitForURL("/temporadas");
  await expect(nav.getByRole("link", { name: "Conquistas" })).toHaveCount(0);

  for (const width of [768, 820, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `sobra em ${width}`).toBeLessThanOrEqual(0);
  }
  await page.context().close();
});

test("gaveta do celular: abre, fecha pelo fundo, pelo Esc e puxando para baixo", async ({ browser }) => {
  const page = await open(browser, devices["Pixel 7"]);
  const more = page.getByRole("button", { name: "Mais" });
  const drawer = page.getByRole("dialog", { name: "Mais opções" });
  await expect(drawer).toBeHidden();
  for (const close of [
    () => page.mouse.click(200, 60),
    () => page.keyboard.press("Escape"),
    async () => {
      const b = (await drawer.locator("[data-folha]").boundingBox())!;
      await page.mouse.move(b.x + b.width / 2, b.y + 16);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2, b.y + 160, { steps: 5 });
      await page.mouse.up();
    },
  ]) {
    await more.click();
    await expect(drawer).toBeVisible();
    await page.waitForTimeout(350);
    await close();
    await expect(drawer).toBeHidden();
  }
  await more.click();
  await drawer.getByRole("link", { name: "Conquistas" }).click();
  await page.waitForURL("/conquistas");
  await expect(drawer).toBeHidden();
  await page.context().close();
});

test("rolar: o que está abaixo surge junto com a rolagem, uma vez, e quem volta encontra a página pronta", async ({ browser }) => {
  const page = await open(browser, devices["Pixel 7"]);
  const espera = page.locator(ESCONDIDO);
  for (const path of ["/privacidade", "/ajuda", "/agenda", "/mapas", "/perfil"]) {
    await page.goto(path);
    await expect(espera.first(), path).toHaveCSS("opacity", "0");
    // Nada some do que a pessoa já está vendo.
    expect(await espera.evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().top < innerHeight - 60).length), path).toBe(0);
    await rolaTudo(page);
    await expect(page.locator("[data-surgir=pronto]").last(), path).toHaveCSS("opacity", "1");
  }

  // Parou no meio, o card para no meio; subiu tudo, fica inteiro; descer de novo não apaga.
  await page.goto("/mapas");
  await expect(espera.first()).toBeAttached();
  const card = await espera.first().elementHandle();
  const rola = (dy: number) => page.evaluate((y) => scrollBy({ top: y, behavior: "instant" }), dy);
  const opacidade = async () => {
    await page.waitForTimeout(900);
    return card!.evaluate((el) => Number(getComputedStyle(el).opacity));
  };
  await rola(await card!.evaluate((el) => el.getBoundingClientRect().top - innerHeight + 90));
  const metade = await opacidade();
  expect(metade).toBeGreaterThan(0.1);
  expect(metade).toBeLessThan(0.9);
  // Continua no meio. Um pixel de acomodação da página muda a terceira casa.
  expect(await opacidade()).toBeCloseTo(metade, 1);
  await rola(400);
  expect(await opacidade()).toBe(1);
  await rola(-400);
  expect(await opacidade()).toBe(1);

  // Botão de um cartão que ainda está surgindo: o clique vale. Pelo teclado, o cartão fica inteiro.
  await page.goto("/agenda");
  const horario = page.locator("[data-surgir=espera] button[aria-expanded]").first();
  await expect(horario).toBeAttached();
  const botao = (await horario.elementHandle())!;
  await rola(await botao.evaluate((el) => el.getBoundingClientRect().top - innerHeight + 150));
  await page.waitForTimeout(900);
  expect(await botao.evaluate((el) => el.closest("[data-surgir]")!.getAttribute("data-surgir"))).toBe("vindo");
  const caixa = (await botao.boundingBox())!;
  await page.mouse.move(caixa.x + 60, caixa.y + 8);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
  expect(await botao.getAttribute("aria-expanded")).toBe("true");
  await page.waitForTimeout(500);
  await botao.evaluate((el) => el.blur());
  await botao.focus();
  expect(await botao.evaluate((el) => el.closest("[data-surgir]")!.getAttribute("data-surgir"))).toBe("pronto");

  await page.goto("/privacidade");
  await expect(espera.first()).toBeAttached();
  // Pulo direto para o fim não deixa buraco no meio.
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await expect(espera).toHaveCount(0);
  await page.getByRole("link", { name: "Ranking" }).last().click();
  await expect(page.getByRole("heading", { level: 1, name: /ranking/i })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: /privacidade/i })).toBeVisible();
  await page.waitForTimeout(600);
  await expect(espera).toHaveCount(0);
  await page.context().close();
});

test("troca de tela: avança, volta com a rolagem e não repete a entrada depois do gesto", async ({ browser }) => {
  const page = await open(browser, devices["Pixel 7"]);
  await page.addInitScript(() => {
    const trocas: string[] = [];
    Object.assign(window, { trocas });
    const original = document.startViewTransition.bind(document);
    document.startViewTransition = ((...args: Parameters<typeof original>) => {
      const troca = original(...args);
      troca.ready.then(() => {
        for (const a of document.getAnimations()) trocas.push((a as CSSAnimation).animationName);
      });
      return troca;
    }) as typeof original;
  });
  const trocas = () => page.evaluate(() => (window as unknown as { trocas: string[] }).trocas.splice(0));
  // A página nova já está no lugar um instante antes de o navegador começar a deslizar: espera.
  const deslizou = async () => {
    const vistas: string[] = [];
    await expect.poll(async () => vistas.push(...(await trocas())) && vistas).toEqual(expect.arrayContaining(["rh-sai", "rh-vem"]));
  };
  await page.goto("/privacidade");
  // Com o esqueleto ainda na tela não há o que rolar, e o toque antes de a página ligar recarrega tudo.
  await expect(page.locator(ESCONDIDO).first()).toBeAttached();
  await page.evaluate(() => scrollTo(0, 500));
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(500);
  // Pelo menu de baixo, que continua na tela.
  await page.getByRole("link", { name: "Ranking" }).last().click();
  await expect(page.getByRole("heading", { level: 1, name: /ranking/i })).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await deslizou();

  // Gesto do aparelho: nenhuma animação nossa por cima, e a rolagem volta.
  await page.evaluate(() => {
    Object.defineProperty(PopStateEvent.prototype, "hasUAVisualTransition", { configurable: true, get: () => true });
    addEventListener("popstate", () => {
      const olha = () => {
        if (location.pathname === "/privacidade" && document.querySelector("main h1")?.textContent?.match(/privacidade/i))
          Object.assign(window, { entrada: document.querySelector(".page-enter")!.getAnimations({ subtree: true }).filter((a) => a.playState !== "finished").length });
        else requestAnimationFrame(olha);
      };
      requestAnimationFrame(olha);
    });
  });
  await page.goBack();
  await expect.poll(() => page.evaluate(() => (window as unknown as { entrada?: number }).entrada)).toBe(0);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(500);
  expect(await trocas()).toEqual([]);

  // Botão "Voltar": desliza ao contrário e solta a página no fim.
  await page.evaluate(() => Object.defineProperty(PopStateEvent.prototype, "hasUAVisualTransition", { get: () => false }));
  await page.getByRole("link", { name: "Ranking" }).last().click();
  await expect(page.getByRole("heading", { level: 1, name: /ranking/i })).toBeVisible();
  await page.getByRole("link", { name: "Política de privacidade" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /privacidade/i })).toBeVisible();
  await trocas();
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /ranking/i })).toBeVisible();
  await deslizou();
  await expect(page.locator("html")).not.toHaveAttribute("data-voltando");
  await page.context().close();
});

test("carregar: o esqueleto tem o formato da página e nada pula quando ela chega", async ({ browser }) => {
  for (const opts of [devices["Pixel 7"], { viewport: { width: 1280, height: 720 } }]) {
    const page = await open(browser, opts);
    // Internet lenta: a página demora, o esqueleto (que já veio antes) não.
    await page.route("**/*", async (route) => {
      const h = route.request().headers();
      if (h["rsc"] && !h["next-router-prefetch"]) await new Promise((r) => setTimeout(r, 1200));
      await route.continue().catch(() => {});
    });
    const esqueleto = page.locator("[data-esqueleto]");
    /** Onde fica, já assentado: no meio da entrada o título ainda está subindo. */
    const altura = async (alvo: string) => {
      await page.waitForTimeout(500);
      return (await page.locator(alvo).first().boundingBox())!.y;
    };
    const CARTAO = ":is(.painel, .painel-destaque)";
    // Um pouco rolada, para a página nova ter de voltar ao topo e não ficar atrás do cabeçalho.
    await page.evaluate(() => scrollTo({ top: 60, behavior: "instant" }));
    // O título não sai do lugar.
    await page.locator('nav a[href="/ranking"]:visible').first().click();
    await expect(esqueleto.locator("h1")).toHaveText("Ranking");
    const titulo = await altura("[data-esqueleto] h1");
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await expect(esqueleto).toHaveCount(0);
    expect(Math.abs((await altura("main h1")) - titulo)).toBeLessThanOrEqual(2);
    // Nem o primeiro cartão. O texto de apoio pode quebrar em uma linha a mais ou a menos.
    for (const path of ["/lobbies", "/agenda"]) {
      await page.locator(`nav a[href="${path}"]:visible`).first().click();
      await expect(esqueleto).toBeVisible();
      const cartao = await altura(`[data-esqueleto] ${CARTAO}`);
      await expect(esqueleto).toHaveCount(0);
      expect(Math.abs((await altura(`main ${CARTAO}`)) - cartao), path).toBeLessThanOrEqual(26);
    }
    // Trocar de dia é a mesma página: ela continua na tela, sem esqueleto.
    await page.locator('nav[aria-label="Semana"] li a:not([aria-current])').first().click();
    await page.waitForTimeout(500);
    await expect(esqueleto).toHaveCount(0);
    await expect(page).toHaveURL(/dia=/);
    await page.context().close();
  }
});

test("reduzir movimento: nada anima", async ({ browser }) => {
  const page = await open(browser, { ...devices["Pixel 7"], reducedMotion: "reduce" });
  for (const path of ["/", "/lobbies", "/agenda", "/ranking"]) {
    await page.goto(path);
    await expect(page.locator("main h1").first()).toBeVisible();
    const moving = await page.evaluate(() =>
      document.getAnimations().map((a) => (a as CSSAnimation).animationName).filter(Boolean),
    );
    expect(moving, path).toEqual([]);
    await expect(page.locator("[data-surgir]"), path).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Mais", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Mais opções" })).toBeVisible();
  await page.context().close();
});

test("perfil: erro não apaga o que a pessoa digitou, e o colado sai limpo", async ({ browser }) => {
  const page = await open(browser, devices["Pixel 7"]);
  await page.goto("/perfil");
  const steam = page.getByLabel("SteamID64", { exact: true });
  const saved = await steam.inputValue();
  await steam.fill("12345");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(steam).toHaveAttribute("aria-invalid", "true");
  await expect(steam).toHaveValue("12345");
  // O mesmo ID (o org tem 76561198010000000), terminado em 5 e colado com espaços.
  await steam.fill(` ${saved.slice(0, 8)} ${saved.slice(8, -1)}5 `);
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText(/salv|atualizad/i).first()).toBeVisible();
  await page.context().close();
});

test("card de realizado: sair, entrar, cancelar, trocar de página e sair da conta", async ({ browser }) => {
  for (const opts of [devices["Pixel 7"], { viewport: { width: 1280, height: 720 } }]) {
    const page = await open(browser, opts);
    const card = page.getByTestId("recado");
    await createLobby(page, "bo1");
    // Depois de um redirect.
    await expect(card).toContainText("Lobby criado");
    await page.getByRole("button", { name: "Sair do lobby" }).click();
    await expect(card).toContainText("Você saiu do lobby");
    // Fica acima do menu do celular e dentro da tela.
    await page.waitForTimeout(400);
    const box = (await card.boundingBox())!;
    const { width, height } = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    const menu = page.locator("nav").filter({ has: page.getByRole("button", { name: "Mais" }) }).last();
    if (width < 768) expect(box.y + box.height).toBeLessThanOrEqual((await menu.boundingBox())!.y);
    // Recarregar não repete.
    await page.reload();
    await expect(page.getByRole("button", { name: "Entrar no lobby" })).toBeVisible();
    await expect(card).toHaveCount(0);

    await page.getByRole("button", { name: "Entrar no lobby" }).click();
    await expect(card).toContainText("Você está no lobby");
    await card.getByRole("button", { name: "Fechar" }).click();
    await expect(card).toBeHidden();

    await page.getByRole("button", { name: "Cancelar este lobby" }).click();
    // Pergunta antes, e "Voltar" não cancela nada.
    await page.getByRole("dialog", { name: "Cancelar este lobby?" }).getByRole("button", { name: "Voltar" }).click();
    await expect(page.getByRole("dialog", { name: "Cancelar este lobby?" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Sair do lobby" })).toBeVisible();
    await page.getByRole("button", { name: "Cancelar este lobby" }).click();

    await page.getByRole("button", { name: "Sim, cancelar" }).click();
    await expect(card).toContainText("Lobby cancelado");
    await expect(page.getByRole("heading", { name: "Este lobby foi cancelado" })).toBeVisible();
    await expect(page.getByText("Vaga livre")).toHaveCount(0);
    // Continua na tela ao trocar de página, e some sozinho.
    await page.getByRole("link", { name: "Ver outros lobbies" }).click();
    await page.waitForURL("/lobbies");
    await expect(card).toBeVisible();
    await page.mouse.move(5, 300);
    await expect(card).toBeHidden({ timeout: 7000 });
    if (width >= 768) {
      await page.getByRole("button", { name: "Sair", exact: true }).click();
      await page.waitForURL("/login");
      await expect(card).toContainText("Você saiu da conta");
    }
    await page.context().close();
  }
});
