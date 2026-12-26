import { devices, expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { login, players } from "./support/flow";

// O Início responde primeiro "tem mix agora?", e nada pula enquanto ele abre.

const [org, , , , jogador] = players;

/** Soma dos deslocamentos de layout desde a abertura (CLS). */
async function deslocamento(p: Page) {
  await p.waitForTimeout(1500);
  return p.evaluate(
    () =>
      new Promise<number>((ok) => {
        let soma = 0;
        new PerformanceObserver((l) => {
          for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) soma += e.value;
        }).observe({ type: "layout-shift", buffered: true });
        setTimeout(() => ok(soma), 100);
      }),
  );
}

test("início: o mix vem primeiro; sem lobby, a agenda ocupa o lugar", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const p = await login(browser, jogador);
  await p.setViewportSize(devices["iPhone 13"].viewport);
  try {
    // Sem lobby aberto: o próximo passo é marcar horário.
    const abertos = await sql`update lobbies set status = 'cancelled' where status not in ('finished', 'cancelled') returning id`;
    expect(abertos.length).toBeGreaterThanOrEqual(0);
    await p.goto("/");
    await expect(p.getByText("Nenhum lobby aberto agora")).toBeVisible();
    await expect(p.getByRole("link", { name: "Marcar meus horários" })).toBeInViewport();
    await expect(p.getByRole("link", { name: "Criar lobby" })).toHaveCount(0);

    // Com lobby: o cartão inteiro cabe na primeira tela, com o aviso em cima.
    await sql`insert into lobbies (created_by) select id from players where nickname = ${org.nick}`;
    await p.goto("/");
    const lobby = p.locator('main a[href^="/lobbies/"]').first();
    await expect(lobby).toContainText("Entrar");
    const caixa = (await lobby.boundingBox())!;
    const barra = (await p.locator("nav:visible").last().boundingBox())!;
    expect(caixa.y + caixa.height).toBeLessThanOrEqual(barra.y);
    await expect(p.getByText("Nenhum lobby aberto agora")).toHaveCount(0);
    // A mira do fundo fica dentro do cartão: nada alarga a página.
    expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect((await p.locator("#seu-resumo").boundingBox())!.y).toBeGreaterThan(caixa.y);
  } finally {
    await sql`update lobbies set status = 'cancelled' where status = 'open'`;
    await sql.end();
    await p.context().close();
  }
});

test("início: o aviso é uma linha, um por visita, e nada pula ao abrir", async ({ browser }) => {
  const p = await login(browser, jogador);
  const tour = p.getByRole("region", { name: "Tour guiado" });
  const app = p.getByRole("region", { name: "Instalar o app" });
  for (const viewport of [devices["iPhone 13"].viewport, { width: 1280, height: 720 }]) {
    await p.setViewportSize(viewport);
    await p.goto("/");
    await expect(tour).toBeVisible();
    await expect(app).toHaveCount(0);
    expect((await tour.boundingBox())!.height).toBeLessThanOrEqual(50);
    expect(await deslocamento(p)).toBeLessThan(0.05);
  }
  // Fechou o tour: o convite do app fica para a próxima visita.
  await tour.getByRole("button", { name: "Agora não" }).click();
  await expect(tour).toHaveCount(0);
  await expect(app).toHaveCount(0);
  await p.reload();
  await expect(app).toBeVisible();
  expect(await deslocamento(p)).toBeLessThan(0.05);
  await app.getByRole("button", { name: "Agora não" }).click();
  // Sem aviso nenhum, o lugar deixa de ser guardado.
  await p.reload();
  await expect(p.getByRole("heading", { name: /^Fala, / })).toBeVisible();
  await p.reload();
  await expect(app).toHaveCount(0);
  await expect(p.locator(".vaga-aviso:visible")).toHaveCount(0);
  expect(await deslocamento(p)).toBeLessThan(0.05);
  await p.context().close();
});
