import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { login } from "./support/flow";

// Meu perfil > Excluir minha conta: a janela confirma, Cancelar não apaga nada,
// "Sim, excluir" apaga o cadastro e a pessoa não entra mais.
test("jogador exclui a própria conta pelo perfil", async ({ browser }) => {
  const p = { nick: "DeSaida", email: "desaida@e2e.local", role: "member" };
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    const [u] = await sql`insert into auth.users (id, email) values (gen_random_uuid(), ${p.email}) returning id`;
    await sql`
      insert into players (user_id, nickname, steam_id64, created_at)
      values (${u.id}, ${p.nick}, '76561198088888888', now() - interval '30 days')`;

    const page = await login(browser, p);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/perfil");
    const open = page.getByRole("button", { name: "Excluir minha conta" });
    await open.scrollIntoViewIfNeeded();
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/perfil-celular.png` });
    await open.click();
    const popup = page.getByRole("dialog", { name: "Excluir sua conta?" });
    await expect(popup).toBeVisible();
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/confirmar-celular.png` });
    await popup.getByRole("button", { name: "Cancelar" }).click();
    await expect(popup).toBeHidden();
    expect((await sql`select status from players where nickname = ${p.nick}`)[0].status).toBe("active");

    await open.click();
    await popup.getByRole("button", { name: "Sim, excluir" }).click();
    await page.waitForURL(/\/login\?aviso=conta-excluida$/);
    await expect(page.getByText("Sua conta foi excluída.")).toBeVisible();
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/excluida-celular.png` });
    const [row] = await sql`select status, user_id, steam_id64 from players where nickname = ${p.nick}`;
    expect(row).toMatchObject({ status: "deleted", user_id: null, steam_id64: null });

    await page.goto("/perfil");
    await expect(page).toHaveURL(/\/login/);
    await page.getByLabel("E-mail", { exact: true }).fill(p.email);
    await page.getByLabel("Senha", { exact: true }).fill("senha-de-teste-e2e");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
  } finally {
    await sql.end();
  }
});
