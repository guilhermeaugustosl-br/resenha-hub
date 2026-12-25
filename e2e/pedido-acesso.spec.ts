import { expect, test, type Page } from "@playwright/test";
import { login, players } from "./support/flow";

// Quem não tem conta pede acesso, o admin aprova ou recusa no Gerenciamento e a
// pessoa cria a senha pelo link. O auth falso só "entrega" e-mail @entrega.local.
test.describe.configure({ mode: "serial" });

const SENHA = "senha-do-novato-123";
const semRolagem = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
let link = "";

async function pedir(page: Page, nick: string, email: string, recado = "") {
  await page.goto("/login");
  await page.getByRole("link", { name: "Pedir acesso" }).click();
  await page.waitForURL("**/pedir-acesso");
  await page.getByLabel("Nick").fill(nick);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Recado").fill(recado);
  await page.getByRole("button", { name: "Enviar pedido" }).click();
  await expect(page.getByText("Pedido enviado!")).toBeVisible();
  await expect(page.getByText("Confira a caixa de spam")).toBeVisible();
}

test("visitante pede acesso pelo celular", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto("/pedir-acesso");
  await page.getByLabel("Nick").fill("x");
  await page.getByLabel("E-mail").fill("fumaca@fora.local");
  await page.getByRole("button", { name: "Enviar pedido" }).click();
  await expect(page.getByText("pelo menos 2 caracteres")).toBeVisible();
  await expect(page.getByLabel("E-mail")).toHaveValue("fumaca@fora.local");
  expect(await semRolagem(page)).toBe(true);
  await pedir(page, "Fumaca", "fumaca@fora.local", "Amigo do Bala, jogo de AWP");
  await pedir(page, "Granada", "granada@entrega.local");
  await pedir(page, "Bala", "outrobala@fora.local");
  await ctx.close();
});

test("admin aprova, recusa e recebe o link quando o e-mail não sai", async ({ browser }) => {
  const admin = await login(browser, players[0]);
  await admin.setViewportSize({ width: 390, height: 844 });
  await admin.goto("/avisos");
  await expect(admin.getByText("Fumaca pediu acesso")).toBeVisible();
  await admin.goto("/admin/pedidos");
  await expect(admin.getByText("Amigo do Bala, jogo de AWP")).toBeVisible();
  await expect(admin.getByText("Já existe um jogador com esse nick")).toBeVisible();
  expect(await semRolagem(admin)).toBe(true);

  await admin.getByRole("button", { name: "Recusar Bala" }).click();
  await expect(admin.getByText("Pedido recusado")).toBeVisible();

  await admin.getByRole("button", { name: "Aprovar Granada" }).click();
  await expect(admin.getByText("O link foi para granada@entrega.local")).toBeVisible();
  await expect(admin.getByText("e-mail enviado, falta criar a senha")).toBeVisible();
  await expect(admin.getByRole("link", { name: "Abrir no meu e-mail" })).toHaveCount(0);

  await admin.getByRole("button", { name: "Aprovar Fumaca" }).click();
  await expect(admin.getByText("mas o e-mail não saiu")).toBeVisible();
  link = await admin.getByLabel("Link de convite").inputValue();
  const mail = await admin.getByRole("link", { name: "Abrir no meu e-mail" }).getAttribute("href");
  expect(mail).toContain("mailto:fumaca%40fora.local");
  expect(mail).toContain(encodeURIComponent(link));
  expect(await semRolagem(admin)).toBe(true);
  await expect(admin.getByText("Nenhum pedido esperando.")).toBeVisible();
  await admin.context().close();
});

test("aprovado cria a senha pelo link e entra", async ({ page }) => {
  // Como chega do e-mail do Supabase: com os tokens depois do "#".
  await page.goto(`${link}#access_token=abc&type=invite`);
  await expect(page.getByText("Seu pedido foi aprovado!")).toBeVisible();
  await expect.poll(() => page.url()).toBe(link);
  await expect(page.getByLabel("Nick")).toHaveValue("Fumaca");
  await expect(page.getByLabel("E-mail")).toHaveValue("fumaca@fora.local");
  await expect(page.getByLabel("E-mail")).not.toBeEditable();
  await page.getByLabel("Senha", { exact: true }).fill(SENHA);
  await page.getByLabel("Confirmar senha").fill(SENHA);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByTestId("tour")).toBeVisible();
});

test("jogador não vê os pedidos", async ({ browser }) => {
  const jogador = await login(browser, players[1]);
  await jogador.goto("/admin/pedidos");
  await jogador.waitForURL((u) => u.pathname === "/");
  await jogador.context().close();
});
