import { expect, test } from "@playwright/test";
import { login, players } from "./support/flow";

// Primeiro acesso de quem chega pelo convite do beta: admin gera os links em
// lote, a pessoa cria a conta no celular, cai nas boas-vindas, cola o SteamID
// e o início para de pedir. Convite usado não vale de novo.
test.describe.configure({ mode: "serial" });

const NEW_EMAIL = "novato@e2e.local";
const NEW_PASSWORD = "senha-do-novato-123";
const STEAM = "76561198099999999";
let links: string[] = [];

test("admin gera 3 convites de uma vez", async ({ browser }) => {
  const admin = await login(browser, players[0]);
  await admin.goto("/admin/convites");
  await admin.getByLabel("Quantos links").fill("3");
  await admin.getByRole("button", { name: "Gerar convites" }).click();
  await expect(admin.getByText("3 convites criados")).toBeVisible();
  links = await admin.getByRole("textbox", { name: /Link de convite/ }).evaluateAll((els) =>
    els.map((e) => (e as HTMLInputElement).value),
  );
  expect(links).toHaveLength(3);
  expect(new Set(links).size).toBe(3);
  const wa = admin.getByRole("link", { name: "WhatsApp" }).first();
  expect(await wa.getAttribute("href")).toContain(encodeURIComponent(links[0]));
  await expect(admin.getByText("Ativo")).toHaveCount(3);
  await admin.context().close();
});

test("novato cria a conta pelo convite no celular e cola o SteamID", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(links[0]);
  await expect(page.getByText("Você foi convidado como")).toBeVisible();
  await page.getByLabel("Nick").fill("Novato");
  await page.getByLabel("E-mail").fill(NEW_EMAIL);
  await page.getByLabel("Senha", { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel("Confirmar senha").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Criar conta" }).click();

  // O tour abre sozinho e, ao fechar, devolve a pessoa ao Bem-vindo.
  const tour = page.getByTestId("tour").getByRole("dialog");
  await expect(tour.getByRole("heading")).toHaveText("Bem-vindo à Resenha");
  await tour.getByRole("button", { name: "Próximo" }).click();
  await expect(tour.getByRole("heading")).toHaveText("Seu resumo");
  await tour.getByRole("button", { name: "Pular tour" }).click();
  await page.waitForURL((u) => u.pathname === "/bem-vindo");
  await expect(page.getByRole("heading", { name: /Bem-vindo à Resenha, Novato/ })).toBeVisible();
  // Só na primeira vez.
  await page.reload();
  await expect(page.getByRole("button", { name: "Começar o tour" })).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(page.getByTestId("tour")).toHaveCount(0);

  // Pulou o passo 1: o início lembra do SteamID.
  await page.goto("/");
  await expect(page.getByText("Falta seu SteamID64")).toBeVisible();
  await page.getByRole("link", { name: "Colar meu SteamID" }).click();
  await page.waitForURL((u) => u.pathname === "/bem-vindo");
  await page.getByLabel("SteamID64").fill(STEAM);
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText(STEAM)).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Fala, Novato/ })).toBeVisible();
  await expect(page.getByText("Falta seu SteamID64")).toHaveCount(0);
  await ctx.close();
});

test("convite usado não vale de novo e o login errado avisa", async ({ page }) => {
  await page.goto(links[0]);
  await expect(page.getByText(/já foi usado ou venceu/)).toBeVisible();

  await page.goto(links[1]);
  await page.getByLabel("Nick").fill("Novato");
  await page.getByLabel("E-mail").fill("outro@e2e.local");
  await page.getByLabel("Senha", { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel("Confirmar senha").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByText("Esse nick já está em uso.")).toBeVisible();
  // O erro não apaga o que a pessoa já digitou.
  await expect(page.getByLabel("E-mail")).toHaveValue("outro@e2e.local");

  await page.goto("/login");
  await page.getByLabel("E-mail", { exact: true }).fill(NEW_EMAIL);
  await page.getByLabel("Senha", { exact: true }).fill("senha-errada-123");
  // O olhinho mostra e esconde o que foi digitado, sem enviar o formulário.
  const senha = page.getByLabel("Senha", { exact: true });
  await expect(senha).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Mostrar senha" }).click();
  await expect(senha).toHaveAttribute("type", "text");
  await expect(senha).toHaveValue("senha-errada-123");
  await page.getByRole("button", { name: "Ocultar senha" }).click();
  await expect(senha).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
  await expect(page.getByLabel("E-mail", { exact: true })).toHaveValue(NEW_EMAIL);

  await page.getByLabel("Senha", { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await expect(page.getByRole("heading", { name: /Fala, Novato/ })).toBeVisible();
});
