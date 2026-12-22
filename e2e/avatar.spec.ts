import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { login, players } from "./support/flow";

// Foto de perfil: o navegador reduz a imagem, o servidor salva no Storage
// (falso, em e2e/support/fake-auth.mjs) e a foto aparece no topo e no perfil.
test("jogador envia, vê e remove a foto de perfil", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const me = players[3];
  try {
    const page = await login(browser, me);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/perfil");
    await expect(page.getByRole("button", { name: "Enviar foto" })).toBeVisible();

    await page.getByLabel("Escolher foto").setInputFiles({
      name: "eu.png",
      mimeType: "image/png",
      buffer: readFileSync("src/app/apple-icon.png"),
    });
    await expect(page.getByText("Foto atualizada.")).toBeVisible();

    const [{ avatar_url: url }] = await sql`select avatar_url from players where nickname = ${me.nick}`;
    expect(url).toMatch(/\/storage\/v1\/object\/public\/avatars\/[0-9a-f-]{36}\/[0-9a-f]{32}\.webp$/);

    // A foto aparece no botão do perfil (topo) já reduzida para 256 px.
    const header = page.getByRole("link", { name: /Meu perfil/ }).locator("img");
    await expect(header).toHaveAttribute("src", url);
    await expect.poll(() => header.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(256);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/perfil-com-foto-celular.png` });

    await page.goto(`/jogadores/${(await sql`select id from players where nickname = ${me.nick}`)[0].id}`);
    await expect(page.getByRole("heading", { name: me.nick })).toBeVisible();
    await expect(page.locator(`main img[src="${url}"]`).last()).toBeVisible();
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/jogador-com-foto-celular.png` });

    await page.goto("/perfil");
    await page.getByRole("button", { name: "Remover foto" }).click();
    await expect(page.getByText("Foto removida.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Enviar foto" })).toBeVisible();
    const [{ avatar_url: after }] = await sql`select avatar_url from players where nickname = ${me.nick}`;
    expect(after).toBeNull();
    // O arquivo antigo some do Storage.
    expect((await fetch(url)).status).toBe(404);
  } finally {
    await sql`update players set avatar_url = null where nickname = ${me.nick}`;
    await sql.end();
  }
});
