import { expect, test } from "@playwright/test";
import { login, players } from "./support/flow";

// Botão "Voltar" (src/components/back-button.tsx): volta para a página de onde a
// pessoa veio; se ela abriu o link direto, vai para a página "de cima".
test("Voltar volta para a página anterior ou para a de cima", async ({ browser }) => {
  const p = await login(browser, players[1]);

  // Páginas do menu não têm "Voltar".
  await p.goto("/perfil");
  await expect(p.getByRole("button", { name: "Voltar" })).toHaveCount(0);

  // Perfil > perfil público > Voltar = de volta ao perfil (não ao ranking).
  await p.getByRole("link", { name: /Ver minhas estatísticas/ }).first().click();
  await p.waitForURL(/\/jogadores\/[0-9a-f-]{36}$/);
  const publicPath = new URL(p.url()).pathname;
  await p.getByRole("button", { name: "Voltar" }).click();
  await p.waitForURL((u) => u.pathname === "/perfil");

  // Link aberto direto (ex.: do WhatsApp): perfil de jogador vai para o ranking.
  await p.goto(publicPath);
  await p.getByRole("button", { name: "Voltar" }).click();
  await p.waitForURL((u) => u.pathname === "/ranking");

  // Página solta sem "pasta de cima" vai para o início.
  await p.goto("/rivalidades");
  await p.getByRole("button", { name: "Voltar" }).click();
  await p.waitForURL((u) => u.pathname === "/");
});
