import { devices, expect, test, type Page } from "@playwright/test";

// /novidades: o story do que mudou no site, aberto a quem não tem conta.
const posicao = (p: Page) => p.getByRole("slider", { name: "Escolher novidade" });
const texto = (p: Page, t: string) => p.getByText(t);

test("visitante passa as novidades pelas setas, teclado, bolinhas e link direto", async ({ page }) => {
  const falhas: string[] = [];
  page.on("response", (r) => r.status() >= 400 && falhas.push(r.url()));
  await page.goto("/novidades");
  await expect(page).toHaveURL(/\/novidades$/);
  // A capa que o WhatsApp mostra no link abre sem login.
  const capa = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect((await page.request.get(new URL(capa!).pathname, { maxRedirects: 0 })).headers()["content-type"]).toBe("image/jpeg");
  await page.getByRole("button", { name: "Pausar" }).click();
  await expect(texto(page, "Arraste para o lado")).toBeInViewport();
  await page.getByRole("button", { name: "Próxima" }).click();
  await expect(texto(page, "Os times fecharam")).toBeInViewport({ ratio: 1 });
  await expect(page).toHaveURL(/#teamspeak$/);
  await page.keyboard.press("ArrowRight");
  await expect(texto(page, "de cara nova")).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Anterior" }).click();
  await expect(texto(page, "Os times fecharam")).toBeInViewport({ ratio: 1 });
  await posicao(page).fill("23");
  await expect(texto(page, "Marque seu horário")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Próxima" })).toBeDisabled();
  await page.getByRole("button", { name: "Ver de novo" }).click();
  await expect(texto(page, "Arraste para o lado")).toBeInViewport({ ratio: 1 });
  // Topo, menu e rodapé do site não ficam por baixo.
  await expect(page.getByRole("contentinfo")).toBeHidden();

  await page.goto("/novidades#draft-room");
  await page.reload();
  await expect(posicao(page)).toHaveAttribute("aria-valuetext", /^7 de 24: Draft Room/);
  await expect(texto(page, "numa tela só para isso")).toBeInViewport({ ratio: 1 });
  expect(falhas).toEqual([]);
  await page.getByRole("link", { name: "Fechar novidades" }).click();
  await expect(page.getByRole("contentinfo")).toBeVisible();
});

test("passa sozinho: imagem pelo tempo, vídeo quando acaba", async ({ page }) => {
  await page.goto("/novidades#busca");
  await expect(posicao(page)).toHaveValue("17");
  const video = page.locator("article:not([inert]) video");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.3);
  await expect(posicao(page)).toHaveValue("18", { timeout: 20_000 });
  await expect(posicao(page)).toHaveValue("19", { timeout: 12_000 });
});

test("cabe em telas pequenas e deitadas", async ({ browser }) => {
  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 664 }, { width: 768, height: 1024 }, { width: 1280, height: 640 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
    await page.goto("/novidades");
    // "Reduzir movimento": não passa sozinho.
    await expect(page.getByRole("button", { name: "Continuar" })).toBeVisible();
    for (const n of [0, 1, 20, 23]) {
      await posicao(page).fill(String(n));
      const item = page.locator("article").nth(n);
      await expect(item.locator("img, video")).toBeInViewport({ ratio: 0.99 });
      await expect(item.getByRole("heading")).toBeInViewport({ ratio: 0.99 });
      await expect(item.locator("p")).toBeInViewport({ ratio: 0.99 });
      expect(await item.evaluate((e) => e.scrollHeight <= e.clientHeight + 1), `${viewport.width} item ${n}`).toBe(true);
    }
    await expect(page.getByRole("link", { name: "Abrir o site" })).toBeInViewport({ ratio: 1 });
    await page.close();
  }
});

test("no celular passa com o dedo e com um toque", async ({ browser }) => {
  const page = await browser.newPage({ ...devices["Pixel 7"] });
  await page.goto("/novidades");
  await page.getByRole("button", { name: "Pausar" }).tap();
  const cdp = await page.context().newCDPSession(page);
  const dedo = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y: 400 }] });
  await dedo("touchStart", 340);
  for (let x = 320; x >= 80; x -= 20) await dedo("touchMove", x);
  await dedo("touchEnd");
  await expect(posicao(page)).toHaveValue("1");
  await page.touchscreen.tap(330, 400);
  await expect(posicao(page)).toHaveValue("2");
  await expect(texto(page, "de cara nova")).toBeInViewport({ ratio: 1 });
  await page.touchscreen.tap(50, 400);
  await expect(posicao(page)).toHaveValue("1");
  await page.close();
});
