import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { login, players } from "./support/flow";

// Gerenciamento interno (/admin): abas, lista de usuários com engrenagem e X,
// e a hierarquia: admin alterna jogador ⇄ organizador; só o superadmin
// promove a admin. Os papéis voltam ao normal no fim (o mix usa os mesmos).
test("superadmin promove a admin; admin só mexe em jogador e organizador", async ({ browser }) => {
  const [chefe, bala, cacau] = players;
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`update players set role = 'superadmin' where nickname = ${chefe.nick}`;
  await sql`delete from players where nickname = 'Descartavel'`;
  await sql`insert into players (nickname) values ('Descartavel')`;
  try {
    const s = await login(browser, chefe);
    await s.setViewportSize({ width: 1280, height: 900 });
    await s.goto("/admin");
    await expect(s).toHaveURL(/\/admin\/usuarios$/);
    for (const tab of ["Usuários", "Convites", "Comprometimento", "Links da comunidade", "Servidores", "Auditoria"])
      await expect(s.getByRole("navigation", { name: "Gerenciamento interno" }).getByRole("link", { name: tab })).toBeVisible();
    await expect(s.getByRole("link", { name: `Editar ${chefe.nick}` })).toHaveCount(0);
    if (process.env.E2E_SHOTS) await s.screenshot({ path: `${process.env.E2E_SHOTS}/usuarios-computador.png`, fullPage: true });

    // Superadmin promove a Bala a admin.
    await s.getByRole("link", { name: `Editar ${bala.nick}` }).click();
    const papel = s.locator("form").filter({ has: s.getByRole("button", { name: "Salvar papel" }) });
    await papel.getByLabel("Papel").selectOption("admin");
    await papel.getByRole("button", { name: "Salvar papel" }).click();
    await expect(papel.getByText("Papel salvo: Admin.")).toBeVisible();

    // Bala (admin) vê os usuários, mas não mexe no superadmin; promover a admin nem aparece.
    const b = await login(browser, bala);
    await b.setViewportSize({ width: 390, height: 844 });
    await b.goto("/admin/usuarios");
    await expect(b.getByRole("button", { name: `Excluir ${chefe.nick}` })).toBeDisabled();
    if (process.env.E2E_SHOTS) await b.screenshot({ path: `${process.env.E2E_SHOTS}/usuarios-celular.png`, fullPage: true });
    await b.getByRole("link", { name: `Editar ${cacau.nick}` }).click();
    const papelB = b.locator("form").filter({ has: b.getByRole("button", { name: "Salvar papel" }) });
    await expect(papelB.getByLabel("Papel").locator("option")).toHaveText(["Jogador", "Organizador"]);
    await papelB.getByLabel("Papel").selectOption("organizer");
    await papelB.getByRole("button", { name: "Salvar papel" }).click();
    await expect(papelB.getByText("Papel salvo: Organizador.")).toBeVisible();
    await expect(papelB.getByLabel("Papel")).toHaveValue("organizer");
    if (process.env.E2E_SHOTS) await b.screenshot({ path: `${process.env.E2E_SHOTS}/editar-celular.png`, fullPage: true });
    await papelB.getByLabel("Papel").selectOption("member");
    await papelB.getByRole("button", { name: "Salvar papel" }).click();
    await expect(papelB.getByText("Papel salvo: Jogador.")).toBeVisible();

    // Convite de admin só o superadmin faz.
    await b.goto("/admin/convites");
    await expect(b.getByLabel("Papel").locator("option")).toHaveText(["Jogador", "Organizador"]);

    // Excluir pelo X, com confirmação.
    await b.goto("/admin/usuarios?q=Descartavel");
    await b.getByRole("button", { name: "Excluir Descartavel" }).click();
    await b.getByRole("button", { name: "Excluir", exact: true }).click();
    await expect(b.getByText("Ninguém encontrado.")).toBeVisible();
    await b.reload();
    await expect(b.getByText("Ninguém encontrado.")).toBeVisible();

    // Superadmin devolve a Bala a jogador.
    await s.goto("/admin/usuarios");
    await s.getByRole("link", { name: `Editar ${bala.nick}` }).click();
    await papel.getByLabel("Papel").selectOption("member");
    await papel.getByRole("button", { name: "Salvar papel" }).click();
    await expect(papel.getByText("Papel salvo: Jogador.")).toBeVisible();
  } finally {
    await sql`update players set role = 'admin' where nickname = ${chefe.nick}`;
    await sql`update players set role = 'member' where nickname in (${bala.nick}, ${cacau.nick})`;
    await sql.end();
  }
});
