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
