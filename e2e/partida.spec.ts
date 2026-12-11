import { expect, test, type Page } from "@playwright/test";
import {
  createLobby,
  fillLobby,
  login,
  players,
  playVeto,
} from "./support/flow";

// Fluxo completo de um mix, como acontece de verdade: 10 pessoas, cada uma na
// própria sessão. Os testes rodam em ordem e dependem um do outro.
test.describe.configure({ mode: "serial" });

let org: Page;
const pages = new Map<string, Page>();
const pageOf = (nick: string) => {
  const p = pages.get(nick);
  if (!p) throw new Error(`sem sessão para ${nick}`);
  return p;
};
const others = () => players.slice(1).map((p) => pageOf(p.nick));

test.beforeAll(async ({ browser }) => {
  for (const p of players) pages.set(p.nick, await login(browser, p));
  org = pageOf(players[0].nick);
});

test.afterAll(async () => {
  for (const p of pages.values()) await p.context().close();
});

test("admin abre a temporada", async () => {
  await org.goto("/temporadas");
  await org.getByRole("button", { name: "Abrir temporada" }).click();
  await expect(org.getByText(/Temporada aberta/)).toBeVisible();
  await expect(org.getByText("em andamento desde")).toBeVisible();
});

test("MD1: lobby → check-in → times → veto → placar → ranking", async () => {
  let lobby = "";
  const winners: string[] = [];
  const losers: string[] = [];

  await test.step("organizador cria o lobby e os 9 entram", async () => {
    lobby = await createLobby(org, "bo1");
    await expect(org.getByText("1/10")).toBeVisible();
    await fillLobby(others(), lobby);
    await org.goto(lobby);
    await expect(org.getByText("10/10")).toBeVisible();
    // Lotou: ninguém mais entra, só na fila.
    await expect(org.getByRole("heading", { name: /Check-in de presença/ })).toBeVisible();
  });

  await test.step("check-in: uns confirmam sozinhos, o organizador confirma o resto", async () => {
    await expect(org.getByRole("button", { name: "Montar times" })).toHaveCount(0);
    for (const page of others().slice(0, 4)) {
      await page.goto(lobby);
      await page.getByRole("button", { name: "Estou pronto" }).click();
      await expect(page.getByText("Presença confirmada. Aguarde os outros.")).toBeVisible();
    }
    await org.goto(lobby);
    await org.getByRole("button", { name: "Estou pronto" }).click();
    await expect(org.getByText("5/10 confirmaram")).toBeVisible();
    for (const p of players.slice(5)) {
      await org.getByRole("button", { name: `Confirmar presença de ${p.nick}` }).click();
      await expect(org.getByRole("button", { name: `Confirmar presença de ${p.nick}` })).toHaveCount(0);
    }
    await expect(org.getByText("Todo mundo confirmou.")).toBeVisible();
  });

  await test.step("organizador monta e confirma os times", async () => {
    await org.getByRole("button", { name: "Montar times" }).click();
    await expect(org.getByRole("heading", { name: "Times" })).toBeVisible();
    await expect(org.locator("li span span", { hasText: /^capitão$/ })).toHaveCount(2);
    // Jogador comum vê os times mas não mexe.
    const p = others()[0];
    await p.goto(lobby);
    await expect(p.getByRole("heading", { name: "Times" })).toBeVisible();
    await expect(p.getByRole("button", { name: "Confirmar times" })).toHaveCount(0);
    await org.getByRole("button", { name: "Confirmar times" }).click();
    await expect(org.getByRole("heading", { name: "Veto de mapas" })).toBeVisible();
  });

  await test.step("capitães fazem o veto do MD1", async () => {
    await playVeto(org, pageOf, lobby);
    await expect(org.getByRole("heading", { name: "Mapas da partida" })).toBeVisible();
    // MD1: 6 bans alternados, sobra 1 mapa (o decider).
    await expect(org.getByText(/^banido por /)).toHaveCount(6);
    await expect(org.locator("ol strong")).toHaveCount(1);
  });

  await test.step("organizador lança o placar e encerra", async () => {
    await org.goto(lobby);
    await org.locator("#a-1").fill("13");
    await org.locator("#b-1").fill("9");
    await org.getByRole("button", { name: "Salvar" }).click();
    await expect(org.getByText(/^Vencedor: Time /)).toBeVisible();
    await org.getByRole("button", { name: "Encerrar partida" }).click();
    await expect(org.getByText(/^Vitória do Time /)).toBeVisible();
    // Tabela de notas: lê quem ganhou (variação positiva maior) e quem perdeu.
    const rows = org.locator("table tbody tr");
    await expect(rows).toHaveCount(10);
    const winnerName = (await org.getByText(/^Vitória do Time /).textContent())!
      .replace(/^Vitória do Time /, "")
      .replace(/!$/, "");
    for (const r of await rows.all()) {
      const [nick, team] = await r.locator("td").allTextContents();
      (team === winnerName ? winners : losers).push(nick);
    }
    expect(winners).toHaveLength(5);
    expect(losers).toHaveLength(5);
  });

  await test.step("ranking, histórico, perfil e temporada refletem a partida", async () => {
    const p = others()[0];
    await p.goto("/ranking");
    const rows = p.locator("table tbody tr");
    await expect(rows).toHaveCount(10);
    // Os 5 primeiros do ranking são os vencedores, com 1 vitória.
    for (let i = 0; i < 5; i++) {
      const cells = await rows.nth(i).locator("td").allTextContents();
      expect(winners).toContain(await rows.nth(i).getByRole("link").textContent());
      expect(cells[3].trim()).toBe("1");
      expect(cells[4]).toMatch(/^1\s/);
    }
    for (let i = 5; i < 10; i++) {
      const cells = await rows.nth(i).locator("td").allTextContents();
      expect(losers).toContain(await rows.nth(i).getByRole("link").textContent());
      expect(cells[4]).toMatch(/^0\s/);
    }

    await p.goto("/partidas");
    const item = p.locator('a[href^="/partidas/"]').first();
    await expect(item).toContainText("13 x 9");
    await item.click();
    await p.waitForURL(/\/partidas\/[0-9a-f-]{36}$/);
    for (const nick of [...winners, ...losers])
      await expect(p.getByRole("link", { name: nick, exact: true }).first()).toBeVisible();

    await p.goto("/temporadas");
    // Ninguém tem as 5 partidas mínimas ainda, mas todos aparecem com 1.
    await expect(p.getByText(/Ainda sem 5 partidas:/)).toContainText(`${players[1].nick} (1)`);
  });
});

test("MD3 com sorteio de mapas: série 2 x 0 encerra sem o 3º mapa", async () => {
  let lobby = "";

  await test.step("jogador comum não cria lobby", async () => {
    const p = others()[0];
    await p.goto("/lobbies/novo");
    await expect(p).toHaveURL(/\?erro=permissao/);
  });

  await test.step("lobby lota e o organizador confirma a presença de todos", async () => {
    lobby = await createLobby(org, "bo3");
    await fillLobby(others(), lobby);
    await org.goto(lobby);
    await org.getByRole("button", { name: "Estou pronto" }).click();
    for (const p of players.slice(1)) {
      await org.getByRole("button", { name: `Confirmar presença de ${p.nick}` }).click();
      await expect(org.getByRole("button", { name: `Confirmar presença de ${p.nick}` })).toHaveCount(0);
    }
    await org.getByRole("button", { name: "Montar times" }).click();
    await org.getByRole("button", { name: "Confirmar times" }).click();
    await expect(org.getByRole("heading", { name: "Veto de mapas" })).toBeVisible();
  });

  await test.step("quem não é capitão só espera; organizador sorteia os mapas", async () => {
    const caps = await org.locator("li span span", { hasText: /^capitão$/ }).count();
    expect(caps).toBe(2);
    const capNicks = await org.locator("h3", { hasText: /^Time / }).allTextContents();
    const plain = players.find((p) => !capNicks.includes(`Time ${p.nick}`) && p.role !== "admin")!;
    const pp = pageOf(plain.nick);
    await pp.goto(lobby);
    await expect(pp.getByText("Aguardando o capitão. A tela atualiza sozinha.")).toBeVisible();
    await expect(pp.getByRole("button", { name: /^Banir / })).toHaveCount(0);

    await org.getByRole("button", { name: "Sortear mapas" }).click();
    await expect(org.getByRole("heading", { name: "Mapas sorteados" })).toBeVisible();
    await expect(org.locator("ol strong")).toHaveCount(3);
  });

  await test.step("placar de 2 mapas e encerra", async () => {
    await expect(org.getByText("Salve o placar dos mapas para definir o vencedor.")).toBeVisible();
    await expect(org.getByRole("button", { name: "Encerrar partida" })).toBeDisabled();
    for (const [order, a, b] of [[1, "13", "5"], [2, "16", "14"]] as const) {
      const form = org.locator("form", { has: org.locator(`#a-${order}`) });
      await org.locator(`#a-${order}`).fill(a);
      await org.locator(`#b-${order}`).fill(b);
      await form.getByRole("button", { name: "Salvar" }).click();
      await expect(form.getByRole("button", { name: "Salvar" })).toBeEnabled();
    }
    await expect(org.getByText(/^Vencedor: Time /)).toBeVisible();
    await org.getByRole("button", { name: "Encerrar partida" }).click();
    await expect(org.getByText(/^Vitória do Time /)).toBeVisible();
    await expect(org.getByRole("heading", { name: "Resultado" }).locator("..")).toContainText("2 x 0");
  });

  await test.step("todo mundo com 2 jogos no ranking e na temporada", async () => {
    const p = others()[1];
    await p.goto("/ranking");
    const rows = p.locator("table tbody tr");
    await expect(rows).toHaveCount(10);
    for (const r of await rows.all()) expect((await r.locator("td").nth(3).textContent())?.trim()).toBe("2");
    await p.goto("/temporadas");
    await expect(p.getByText(/Ainda sem 5 partidas:/)).toContainText(`${players[1].nick} (2)`);
    await p.goto("/partidas");
    await expect(p.locator('a[href^="/partidas/"]')).toHaveCount(2);
  });
});
