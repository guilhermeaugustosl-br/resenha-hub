import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { login, players } from "./support/flow";

// Sem SteamID64 no perfil o servidor barra o jogador e a partida nem libera
// ("Falta SteamID no perfil de: ..."). Então o site já barra na entrada do lobby.
test("sem SteamID não entra no lobby; com SteamID entra", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const [org, , , , , , , , , , kiko] = players;
  const [{ steam_id64: steam }] = await sql`select steam_id64 from players where nickname = ${kiko.nick}`;
  const [{ steam_id64: orgSteam }] = await sql`select steam_id64 from players where nickname = ${org.nick}`;
  try {
    await sql`update players set steam_id64 = null where nickname = ${kiko.nick}`;

    // Organizador sem SteamID também não entra marcando "Eu vou jogar".
    await sql`update players set steam_id64 = null where nickname = ${org.nick}`;
    const o = await login(browser, org);
    await o.goto("/lobbies/novo");
    await o.getByRole("button", { name: "Criar lobby" }).click();
    await expect(o.getByText(/não tem SteamID64 no perfil/)).toBeVisible();
    await sql`update players set steam_id64 = ${orgSteam} where nickname = ${org.nick}`;
    await o.getByLabel(/Eu vou jogar/).uncheck();
    await o.getByRole("button", { name: "Criar lobby" }).click();
    await o.waitForURL(/\/lobbies\/[0-9a-f-]{36}$/);
    const lobbyPath = new URL(o.url()).pathname;

    const k = await login(browser, kiko);
    await k.setViewportSize({ width: 390, height: 844 });
    await k.goto(lobbyPath);
    await expect(k.getByText("Falta o SteamID64 no seu perfil")).toBeVisible();
    await expect(k.getByRole("button", { name: /Entrar no lobby|Entrar na fila/ })).toHaveCount(0);
    await expect(k.getByRole("link", { name: "Colocar meu SteamID" })).toHaveAttribute("href", "/bem-vindo");
    if (process.env.E2E_SHOTS) await k.screenshot({ path: `${process.env.E2E_SHOTS}/sem-steamid-celular.png` });

    // Com o SteamID cadastrado o botão volta.
    await sql`update players set steam_id64 = ${steam} where nickname = ${kiko.nick}`;
    await k.reload();
    await k.getByRole("button", { name: "Entrar no lobby" }).click();
    await expect(k.getByRole("button", { name: "Sair do lobby" })).toBeVisible();
  } finally {
    await sql`update players set steam_id64 = ${steam} where nickname = ${kiko.nick}`;
    await sql`update players set steam_id64 = ${orgSteam} where nickname = ${org.nick}`;
    await sql`update lobbies set status = 'cancelled' where status in ('open', 'full')`;
    await sql.end();
  }
});

test("perfil do jogador tem botão que abre a Steam dele; sem SteamID não tem", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const [org, , , , , , , , , , kiko] = players;
  const [{ id, steam_id64: steam }] = await sql`select id, steam_id64 from players where nickname = ${kiko.nick}`;
  try {
    const page = await login(browser, org);
    await page.goto(`/jogadores/${id}`);
    const botao = page.getByRole("link", { name: `Abrir o perfil de ${kiko.nick} na Steam` });
    await expect(botao).toHaveAttribute("href", `https://steamcommunity.com/profiles/${steam}`);
    await expect(botao).toHaveAttribute("target", "_blank");
    if (process.env.E2E_SHOTS) {
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/perfil-computador.png` });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/perfil-celular.png` });
    }

    await sql`update players set steam_id64 = null where id = ${id}`;
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: kiko.nick })).toBeVisible();
    await expect(botao).toHaveCount(0);
  } finally {
    await sql`update players set steam_id64 = ${steam} where id = ${id}`;
    await sql.end();
  }
});

test("Meu perfil ensina a ligar o Leetify só quando falta algo", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const kiko = players[10];
  const [{ steam_id64: steam }] = await sql`select steam_id64 from players where nickname = ${kiko.nick}`;
  try {
    const page = await login(browser, kiko);
    // Aqui não há chave do Leetify: sem resposta de lá, o site não cobra a conta de ninguém.
    await page.goto("/perfil");
    await expect(page.getByRole("heading", { name: "Minhas funções" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mostre seu Premier" })).toHaveCount(0);

    await sql`update players set steam_id64 = null where nickname = ${kiko.nick}`;
    await page.reload();
    await expect(page.getByRole("heading", { name: "Mostre seu Premier" })).toBeVisible();
    await expect(page.getByRole("link", { name: "leetify.com" })).toHaveAttribute("target", "_blank");
  } finally {
    await sql`update players set steam_id64 = ${steam} where nickname = ${kiko.nick}`;
    await sql.end();
  }
});
