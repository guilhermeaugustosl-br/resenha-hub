import { expect, test, type Page } from "@playwright/test";
import { login, players } from "./support/flow";

// A página /comunidade substitui a descrição do grupo do WhatsApp. Os links
// públicos vêm da migração; endereço, senhas e IP o admin cadastra na tela
// (nunca no código, o repositório é público). Valores abaixo são de teste.
async function addItem(
  a: Page,
  item: { section: string; kind: string; label: string; value?: string; url?: string; note?: string; position: number },
) {
  const form = a.locator("form").filter({ has: a.getByRole("button", { name: "Adicionar" }) });
  await form.getByLabel("Bloco").selectOption({ label: item.section });
  await form.getByLabel("Tipo").selectOption(item.kind);
  await form.getByLabel("Nome").fill(item.label);
  await form.getByLabel("Texto").fill(item.value ?? "");
  await form.getByLabel("Link").fill(item.url ?? "");
  await form.getByLabel("Observação").fill(item.note ?? "");
  await form.getByLabel("Ordem").fill(String(item.position));
  await form.getByRole("button", { name: "Adicionar" }).click();
  await expect(form.getByText("Adicionado.")).toBeVisible();
}

test("admin monta a página da comunidade e o jogador vê, copia e abre", async ({ browser }) => {
  const [admin, bala] = players;
  const a = await login(browser, admin);
  await a.goto("/admin/comunidade");

  // Link perigoso não passa.
  const form = a.locator("form").filter({ has: a.getByRole("button", { name: "Adicionar" }) });
  await form.getByLabel("Tipo").selectOption("link");
  await form.getByLabel("Nome").fill("Malandro");
  await form.getByLabel("Link").fill("javascript:alert(1)");
  await form.getByRole("button", { name: "Adicionar" }).click();
  await expect(form.getByText(/precisa começar com https/)).toBeVisible();

  await addItem(a, { section: "TeamSpeak", kind: "copy", label: "Endereço do TS", value: "ts.exemplo.net", url: "ts3server://ts.exemplo.net", position: 1 });
  await addItem(a, { section: "TeamSpeak", kind: "password", label: "RESENHA CS2", value: "senha-sala-1", note: "Sala 1", position: 20 });
  await addItem(a, { section: "TeamSpeak", kind: "password", label: "RESENHA2 CS2", value: "senha-sala-2", note: "Sala 2", position: 21 });
  await addItem(a, { section: "Servidor Mix / Treino", kind: "copy", label: "Console do CS2", value: "connect 10.0.0.1:27015", url: "steam://connect/10.0.0.1:27015", note: "Cole no console (tecla ')", position: 1 });

  // Jogador comum: vê tudo, senha escondida até tocar em Mostrar.
  const b = await login(browser, bala);
  await b.setViewportSize({ width: 390, height: 844 });
  await b.goto("/comunidade");
  await expect(b.getByRole("heading", { name: "TeamSpeak" })).toBeVisible();
  await expect(b.getByText("ts.exemplo.net")).toBeVisible();
  await expect(b.getByRole("link", { name: /Abrir no TeamSpeak/ })).toHaveAttribute("href", "ts3server://ts.exemplo.net");
  await expect(b.getByRole("link", { name: /Abrir no CS2/ })).toHaveAttribute("href", "steam://connect/10.0.0.1:27015");
  await expect(b.getByRole("link", { name: /Como entrar no servidor/ })).toHaveAttribute("href", "https://www.youtube.com/watch?v=TEFHQi8xzAc");
  await expect(b.getByRole("link", { name: /Grupo da Resenha na Steam/ })).toBeVisible();
  await expect(b.getByText("senha-sala-1")).toHaveCount(0);
  await expect(b.getByRole("link", { name: "Editar" })).toHaveCount(0);
  if (process.env.E2E_SHOTS) await b.screenshot({ path: `${process.env.E2E_SHOTS}/comunidade-celular.png`, fullPage: true });
  await b.getByRole("button", { name: "Mostrar" }).first().click();
  await expect(b.getByText("senha-sala-1")).toBeVisible();
  await b.getByRole("button", { name: "Copiar senha de RESENHA CS2" }).click();
  await expect(b.getByRole("button", { name: "Copiar senha de RESENHA CS2" })).toHaveText("Copiado!");

  // Jogador comum não entra na tela de edição.
  await b.goto("/admin/comunidade");
  await expect(b).not.toHaveURL(/admin\/comunidade/);

  if (process.env.E2E_SHOTS) {
    await a.setViewportSize({ width: 1280, height: 900 });
    await a.goto("/comunidade");
    await a.screenshot({ path: `${process.env.E2E_SHOTS}/comunidade-computador.png`, fullPage: true });
    await a.goto("/admin/comunidade");
    await a.screenshot({ path: `${process.env.E2E_SHOTS}/admin-comunidade-computador.png`, fullPage: true });
  }
});
