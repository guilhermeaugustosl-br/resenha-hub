import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { createLobby, fillLobby, flights, login, players, playVeto, recordFlights } from "./support/flow";

// Draft dos capitães → veto → PARTIDA LIBERADA → página da partida.
// Sem servidor CS2 de verdade: o servidor cadastrado não tem RCON, então a
// liberação cai no plano B (comando para o console) e a conexão real não é testada.
test.describe.configure({ mode: "serial" });

const pages = new Map<string, Page>();
const pageOf = (nick: string) => pages.get(nick)!;
const squad = players.slice(1, 10);
let org: Page;
/** Nenhuma largura pode criar rolagem para os lados (celular, tablet e computador). */
async function noSideScroll(page: Page) {
  const back = page.viewportSize()!;
  for (const width of [320, 375, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  }
  await page.setViewportSize(back);
}
const db = () => postgres(process.env.DATABASE_URL!, { max: 1 });

test.beforeAll(async ({ browser }) => {
  for (const p of players.slice(0, 10)) pages.set(p.nick, await login(browser, p));
  org = pageOf(players[0].nick);
});
test.afterAll(async () => {
  const sql = db();
  await sql`update players set avatar_url = null`;
  await sql.end();
  for (const p of pages.values()) await p.context().close();
});

test("draft dos capitães e lobby que vira página da partida", async () => {
  let lobby = "";
  const capA = players[0];
  const capB = squad[0];
  const plain = pageOf(squad[3].nick);

  await test.step("lobby lotado, servidor definido e check-in feito", async () => {
    lobby = await createLobby(org, "bo1");
    await fillLobby(squad.map((p) => pageOf(p.nick)), lobby);
    const sql = db();
    try {
      const [srv] = await sql`insert into game_servers (name, host, port) values ('Servidor E2E', '127.0.0.1', 27999) returning id`;
      await sql`update lobbies set server_id = ${srv.id} where id = ${lobby.split("/").pop()!}`;
      await sql`update lobby_players set checked_in_at = now() where lobby_id = ${lobby.split("/").pop()!}`;
      // Funções declaradas aparecem no draft (apoio visual, não bloqueiam nada).
      await sql`update players set cs_role_main = 'awper', cs_role_alt = 'support' where nickname = ${squad[1].nick}`;
      // Uma foto que abre e uma que falha (Steam fora do ar): a segunda vira a inicial.
      await sql`update players set avatar_url = '/icon-192.png' where nickname = ${squad[1].nick}`;
      await sql`update players set avatar_url = '/nao-existe.webp' where nickname = ${squad[2].nick}`;
    } finally {
      await sql.end();
    }
    await org.goto(lobby);
    await expect(org.getByRole("button", { name: "Montar times" })).toBeVisible();
  });

  await test.step("draft: par ou ímpar secreto", async () => {
    await org.getByLabel("Capitão 1").selectOption({ label: `${capA.nick} (você)` });
    await org.getByLabel("Capitão 2").selectOption({ label: capB.nick });
    await org.getByLabel(/Draft dos capitães/).check();
    await org.getByRole("button", { name: "Montar times" }).click();
    await expect(org.getByRole("heading", { name: "Draft Room" })).toBeVisible();
    await org.getByRole("button", { name: "2", exact: true }).click();
    await expect(org.getByText("Você escolheu 2. Esperando o outro capitão.")).toBeVisible();
    // Quem não é capitão não joga e não vê o número.
    await plain.goto(lobby);
    await expect(plain.getByRole("button", { name: "2", exact: true })).toHaveCount(0);
    await expect(plain.getByText("Já escolheu", { exact: true })).toHaveCount(1);
    await expect(plain.getByText(/jogou/)).toHaveCount(0);
    await noSideScroll(plain);
    // O capitão 2 faz o draft inteiro no celular.
    const b = pageOf(capB.nick);
    await b.setViewportSize({ width: 390, height: 844 });
    await b.goto(lobby);
    await b.getByRole("button", { name: "3", exact: true }).click();
    await expect(b.getByText(/soma 5 \(ímpar\)/)).toBeVisible();
  });

  const myTurn = (p: Page) => p.getByRole("heading", { name: "Sua vez de escolher" });
  const cards = (p: Page) => p.getByRole("button", { name: /^Selecionar / });
  const pickButton = (p: Page) => p.getByRole("button", { name: "Escolher", exact: true });
  /** Quem está na vez e quem espera, segundo a própria página. */
  const turns = async () => {
    const b = pageOf(capB.nick);
    await org.goto(lobby);
    await expect(myTurn(org).or(org.getByRole("heading", { name: /^Vez do time / }))).toBeVisible();
    const onTurn = (await myTurn(org).isVisible()) ? org : b;
    await onTurn.goto(lobby);
    await expect(myTurn(onTurn)).toBeVisible();
    return { onTurn, waiting: onTurn === org ? b : org };
  };

  await test.step("draft: escolha em dois passos, ao vivo e sem escolha dupla", async () => {
    const { onTurn, waiting } = await turns();
    // Funções na carta e card de stats pelo ícone, sem atrapalhar a escolha.
    await expect(onTurn.getByRole("button", { name: `Selecionar ${squad[1].nick}` })).toContainText("AWPer");
    await onTurn.getByRole("button", { name: `Ver stats de ${squad[1].nick}` }).click();
    await expect(onTurn.getByRole("dialog", { name: `Stats de ${squad[1].nick}` })).toContainText("Support");
    await onTurn.keyboard.press("Escape");

    // Foto do perfil na carta; a que não carrega dá lugar à inicial do nick.
    const photo = onTurn.getByRole("button", { name: `Selecionar ${squad[1].nick}` }).locator("img");
    await expect.poll(() => photo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    const broken = onTurn.getByRole("button", { name: `Selecionar ${squad[2].nick}` });
    await expect(broken.locator("img")).toHaveCount(0);
    await expect(broken).toContainText(squad[2].nick[0]);

    // Quem espera ou só assiste vê as cartas, mas não tem o que apertar.
    for (const p of [waiting, plain]) {
      await p.goto(lobby);
      await expect(p.getByRole("heading", { name: /^Vez do time / })).toBeVisible();
      await expect(cards(p)).toHaveCount(0);
      // Sugestão é só do capitão da vez: nem na tela, nem nos dados da página.
      await expect(p.getByText("Sugestões do motor")).toHaveCount(0);
      expect(await p.content()).not.toContain("Final previsto");
    }
    // Tocar na sugestão só seleciona a carta do jogador; quem confirma é a pessoa.
    const tip = onTurn.getByRole("group").filter({ hasText: "Sugestões do motor" }).getByRole("button");
    await expect(tip).toHaveCount(3);
    await expect(tip.first()).toContainText("Final previsto");
    await tip.first().click();
    await expect(onTurn.locator('[data-carta] button[aria-pressed="true"]')).toHaveCount(1);
    await expect(onTurn.getByText("0/8 escolhidos")).toBeVisible();
    await onTurn.getByRole("button", { name: "Cancelar", exact: true }).click();

    // Outra aba do mesmo capitão fica parada na 1ª escolha.
    const stale = await onTurn.context().newPage();
    await stale.goto(lobby);
    await cards(stale).nth(1).click();

    // Um toque só seleciona; cancelar e Esc soltam.
    await cards(onTurn).first().click();
    await expect(onTurn.getByText("Escolha definitiva")).toBeVisible();
    await noSideScroll(onTurn);
    await onTurn.getByRole("button", { name: "Cancelar", exact: true }).click();
    await expect(pickButton(onTurn)).toHaveCount(0);
    await expect(onTurn.getByText("0/8 escolhidos")).toBeVisible();

    // Só com o teclado: Enter seleciona, o foco vai para "Escolher", Enter confirma.
    await cards(onTurn).first().focus();
    await onTurn.keyboard.press("Enter");
    await expect(pickButton(onTurn)).toBeFocused();
    await onTurn.keyboard.press("Escape");
    await expect(cards(onTurn).first()).toBeFocused();
    await onTurn.keyboard.press("Enter");
    await expect(pickButton(onTurn)).toBeFocused();
    await onTurn.keyboard.press("Enter");
    await expect(onTurn.getByText("1/8 escolhidos")).toBeVisible();

    // A outra aba tenta escolher de novo: erro na tela e nenhuma escolha a mais.
    await pickButton(stale).click();
    await expect(stale.getByRole("alert").filter({ hasText: "Não é a sua vez." })).toBeVisible();
    await expect(stale.getByText("1/8 escolhidos")).toBeVisible();
    await expect(pickButton(stale)).toHaveCount(0);
    await stale.close();

    // O outro capitão recebe a vez sem recarregar a página (volta do app no celular).
    await expect(waiting.getByText("0/8 escolhidos")).toBeVisible();
    await waiting.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(myTurn(waiting)).toBeVisible();
    await expect(waiting.getByText("1/8 escolhidos")).toBeVisible();
  });

  await test.step("draft: desfazer pede confirmação e o novo draft começa limpo", async () => {
    const { onTurn } = await turns();
    await cards(onTurn).first().click();
    await expect(pickButton(onTurn)).toBeVisible();
    await expect(plain.getByRole("button", { name: "Desfazer times" })).toHaveCount(0);
    await org.getByRole("button", { name: "Desfazer times" }).click();
    await expect(org.getByText("Isso apaga todas as escolhas do draft.")).toBeVisible();
    await org.getByRole("button", { name: "Apagar e desfazer" }).click();
    await org.getByLabel("Capitão 1").selectOption({ label: `${capA.nick} (você)` });
    await org.getByLabel("Capitão 2").selectOption({ label: capB.nick });
    await org.getByLabel(/Draft dos capitães/).check();
    await org.getByRole("button", { name: "Montar times" }).click();
    await org.getByRole("button", { name: "1", exact: true }).click();
    await expect(org.getByText(/^Você escolheu 1/)).toBeVisible();
    const b = pageOf(capB.nick);
    await b.goto(lobby);
    await b.getByRole("button", { name: "1", exact: true }).click();
    await expect(b.getByText(/soma 2 \(par\)/)).toBeVisible();
    for (const p of [org, b]) await expect(pickButton(p)).toHaveCount(0);
  });

  await test.step("draft: escolhas alternadas até fechar 5x5", async () => {
    const captains = [org, pageOf(capB.nick)];
    for (const p of captains) await recordFlights(p);
    for (let i = 0; i < 8; i++) {
      // Metade com "reduzir movimento": tudo funciona igual e nada se move.
      const still = i >= 4;
      for (const p of captains) await p.emulateMedia({ reducedMotion: still ? "reduce" : "no-preference" });
      const { onTurn } = await turns();
      await expect(onTurn.getByText(`${i}/8 escolhidos`)).toBeVisible();
      await cards(onTurn).first().click();
      const id = await onTurn.locator('input[name="playerId"]').inputValue();
      // Abrir a página não repete a animação das escolhas antigas.
      expect(await flights(onTurn)).toEqual([]);
      await pickButton(onTurn).click();
      await expect(onTurn.getByText(`${i + 1}/8 escolhidos`)).toBeVisible();
      expect(await flights(onTurn)).toEqual(still ? [] : [id]);
      await expect(onTurn.locator("[data-voo]")).toHaveCount(0);
      await noSideScroll(onTurn);
    }
    for (const p of captains) await p.emulateMedia({ reducedMotion: null });
    // Quem não organiza vê os times, sem o botão de confirmar.
    await plain.goto(lobby);
    await expect(plain.getByRole("heading", { name: "Times fechados" })).toBeVisible();
    await expect(plain.getByRole("button", { name: "Confirmar times" })).toHaveCount(0);
    await org.goto(lobby);
    await expect(org.getByRole("heading", { name: "Times fechados" })).toBeVisible();
    await expect(org.getByRole("button", { name: "Sortear de novo" })).toHaveCount(0);
    // Composição pelas funções principais no time de quem pegou o AWPer.
    await expect(org.getByRole("listitem").filter({ hasText: "AWP: coberta" })).toBeVisible();
    await noSideScroll(org);
    await org.getByRole("button", { name: "Confirmar times" }).click();
    await expect(org.getByRole("heading", { name: "Veto de mapas" })).toBeVisible();
    await playVeto(org, pageOf, lobby);
  });

  let matchPath = "";
  await test.step("PARTIDA LIBERADA: uma vez só, e todos vão para a página da partida", async () => {
    await org.goto(lobby);
    await expect(plain.getByRole("button", { name: "Partida liberada" })).toHaveCount(0);
    await org.getByRole("button", { name: "Partida liberada" }).click();
    // O organizador vai junto para a página da partida. Sem RCON cadastrado:
    // plano B com o comando para colar no console, já aberto nas ferramentas.
    await org.waitForURL(/\/partidas\/[0-9a-f-]{36}$/);
    await expect(org.getByText(/não conseguiu carregar a partida no servidor/)).toBeVisible();
    await expect(org.getByText(/^matchzy_loadmatch_url /)).toBeVisible();
    await expect(org.getByText(/Servidor: sem senha RCON/)).toBeVisible();
    // Jogador abre o lobby e cai direto na página da partida.
    await plain.goto(lobby);
    await plain.waitForURL(/\/partidas\/[0-9a-f-]{36}$/);
    matchPath = new URL(plain.url()).pathname;
    await expect(plain.getByRole("button", { name: "Partida liberada" })).toBeVisible();
    await expect(plain.getByText("Partida liberada · aguardando jogadores")).toBeVisible();
    await expect(plain.getByRole("heading", { name: "Eventos da partida" })).toBeVisible();
    await expect(plain.locator("ol li", { hasText: "Partida liberada" })).toHaveCount(1);
    await expect(plain.getByRole("button", { name: "Copiar IP" })).toBeVisible();
    // Recarregar e voltar: mesmo estado, vindo do banco.
    await plain.reload();
    await expect(plain.getByRole("button", { name: "Partida liberada" })).toBeVisible();
    await plain.goto("/");
    await plain.goto(lobby);
    await plain.waitForURL(matchPath);
    // Clicar de novo não libera outra vez.
    await org.goto(lobby);
    await org.waitForURL(matchPath);
    await expect(org.getByText("Ferramentas do organizador")).toBeVisible();
    const sql = db();
    try {
      const id = lobby.split("/").pop()!;
      expect((await sql`select count(*)::int n from matches where lobby_id = ${id}`)[0].n).toBe(1);
      expect((await sql`select count(*)::int n from match_draft_picks p join matches m on m.id = p.match_id where m.lobby_id = ${id}`)[0].n).toBe(8);
      expect((await sql`select count(*)::int n from audit_log where action = 'match.server_released' and entity_id = ${id}`)[0].n).toBe(1);
      expect((await sql`select count(*)::int n from audit_log where action = 'draft.parity_revealed' and entity_id = ${id}`)[0].n).toBe(2);
    } finally {
      await sql.end();
    }
  });

  await test.step("organizador fecha pelo lobby (gerenciar) e a página vira o resultado", async () => {
    await org.goto(`${lobby}?gerenciar=1`);
    await org.locator("#a-1").fill("13");
    await org.locator("#b-1").fill("7");
    await org.getByRole("button", { name: "Salvar" }).click();
    await org.getByRole("button", { name: "Encerrar partida" }).click();
    await org.getByRole("button", { name: "Sim, encerrar" }).click();
    await expect(org.getByText(/^Vitória do Time /)).toBeVisible();
    await plain.goto(matchPath);
    await expect(plain.getByText(/Vitória do/)).toBeVisible();
    await expect(plain.getByText(/^Eventos da partida \(\d+\)$/)).toBeVisible();
  });

  await test.step("Bora mais uma: mesmo grupo num lobby novo, cada um só confirma presença", async () => {
    // Jogador comum não chama; depois que o organizador chama, vê o caminho.
    await expect(plain.getByRole("button", { name: "Bora mais uma" })).toHaveCount(0);
    await org.goto(matchPath);
    await org.getByRole("button", { name: "Bora mais uma" }).click();
    await org.waitForURL(/\/lobbies\/[0-9a-f-]{36}$/);
    const next = new URL(org.url()).pathname;
    expect(next).not.toBe(lobby);
    await expect(org.getByText("10/10")).toBeVisible();
    await expect(org.getByText("1/10 confirmaram")).toBeVisible();
    await plain.goto(matchPath);
    await plain.getByRole("link", { name: "Ir para o lobby" }).click();
    await plain.waitForURL(next);
    await expect(plain.getByText(/perde a vaga para o próximo da fila, sem levar falta/)).toBeVisible();
    await plain.getByRole("button", { name: "Estou pronto" }).click();
    await expect(plain.getByText("Presença confirmada. Aguarde os outros.")).toBeVisible();
    // Não deixa lobby aberto para os próximos testes.
    await org.goto(next);
    await org.getByRole("button", { name: "Cancelar este lobby" }).click();
    await org.getByRole("button", { name: "Sim, cancelar" }).click();
    await expect(org.getByText("Cancelado").first()).toBeVisible();
  });
});
