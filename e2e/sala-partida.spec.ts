import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { createLobby, fillLobby, login, players, playVeto } from "./support/flow";

// Draft dos capitães → veto → PARTIDA LIBERADA → página da partida.
// Sem servidor CS2 de verdade: o servidor cadastrado não tem RCON, então a
// liberação cai no plano B (comando para o console) e a conexão real não é testada.
test.describe.configure({ mode: "serial" });

const pages = new Map<string, Page>();
const pageOf = (nick: string) => pages.get(nick)!;
const squad = players.slice(1, 10);
let org: Page;
const db = () => postgres(process.env.DATABASE_URL!, { max: 1 });

test.beforeAll(async ({ browser }) => {
  for (const p of players.slice(0, 10)) pages.set(p.nick, await login(browser, p));
  org = pageOf(players[0].nick);
});
test.afterAll(async () => {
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
    await expect(org.getByRole("heading", { name: "Draft dos capitães" })).toBeVisible();
    await org.getByRole("button", { name: "2", exact: true }).click();
    await expect(org.getByText("Você escolheu 2. Esperando o outro capitão.")).toBeVisible();
    // Quem não é capitão não joga e não vê o número.
    await plain.goto(lobby);
    await expect(plain.getByRole("button", { name: "2", exact: true })).toHaveCount(0);
    await expect(plain.getByText("✔ já escolheu (número escondido)")).toHaveCount(1);
    await expect(plain.getByText(/jogou/)).toHaveCount(0);
    const b = pageOf(capB.nick);
    await b.goto(lobby);
    await b.getByRole("button", { name: "3", exact: true }).click();
    await expect(b.getByText(/soma 5 \(ímpar\)/)).toBeVisible();
  });

  await test.step("draft: escolhas alternadas até fechar 5x5", async () => {
    for (let i = 0; i < 8; i++) {
      // A página diz de quem é a vez; o capitão da vez escolhe o 1º disponível.
      await org.goto(lobby);
      const turn = org.getByText("Sua vez: escolha um jogador.").or(org.getByText(/^Vez do time /));
      await expect(turn).toBeVisible();
      const c = (await org.getByText("Sua vez: escolha um jogador.").isVisible()) ? org : pageOf(capB.nick);
      await c.goto(lobby);
      await expect(c.getByText("Sua vez: escolha um jogador.")).toBeVisible();
      await expect(c.getByText(`${i}/8 escolhidos`)).toBeVisible();
      if (i === 0) {
        // Funções e card de stats na lista do draft, sem atrapalhar a escolha.
        const opt = c.locator("div", { has: c.getByRole("button", { name: `Ver stats de ${squad[1].nick}` }) }).last();
        await expect(opt).toContainText("AWPer");
        await c.getByRole("button", { name: `Ver stats de ${squad[1].nick}` }).click();
        await expect(c.getByRole("dialog", { name: `Stats de ${squad[1].nick}` })).toContainText("Support");
        await c.keyboard.press("Escape");
      }
      await c.locator("form button[name=playerId]:enabled").first().click();
      await expect(c.getByText(`${i}/8 escolhidos`)).toHaveCount(0);
    }
    await org.goto(lobby);
    await expect(org.getByRole("heading", { name: "Times" })).toBeVisible();
    await expect(org.getByRole("button", { name: "Sortear de novo" })).toHaveCount(0);
    // Composição pelas funções principais no time de quem pegou o AWPer.
    await expect(org.getByText("AWPer", { exact: true }).first()).toBeVisible();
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
      expect((await sql`select count(*)::int n from audit_log where action = 'draft.parity_revealed' and entity_id = ${id}`)[0].n).toBe(1);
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
    await expect(org.getByText("Cancelado").first()).toBeVisible();
  });
});
