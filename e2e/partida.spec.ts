import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import {
  createLobby,
  fillLobby,
  login,
  montarTimes,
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
// Os 9 que fecham o 5x5 com o organizador; o 11º (reserva) fica para a fila.
const squad = players.slice(1, 10);
const reserve = players[10];
const others = () => squad.map((p) => pageOf(p.nick));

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
    for (const p of squad.slice(4)) {
      await org.getByRole("button", { name: `Confirmar presença de ${p.nick}` }).click();
      await expect(org.getByRole("button", { name: `Confirmar presença de ${p.nick}` })).toHaveCount(0);
    }
    await expect(org.getByText("Todo mundo confirmou.")).toBeVisible();
  });

  await test.step("organizador monta e confirma os times", async () => {
    // Quem abriu o lobby escolhe os capitães: ele mesmo e o 1º do esquadrão.
    await montarTimes(org, `${players[0].nick} (você)`, squad[0].nick);
    const caps = org.locator("li", { has: org.locator("span span", { hasText: /^capitão$/ }) });
    await expect(caps).toHaveCount(2);
    await expect(caps.filter({ hasText: players[0].nick })).toHaveCount(1);
    await expect(caps.filter({ hasText: squad[0].nick })).toHaveCount(1);
    // Capitães não aparecem para trocar de time.
    await expect(org.getByLabel(/^Jogador do time /).first().locator("option")).toHaveCount(4);
    // Jogador comum vê os times mas não mexe.
    const p = others()[0];
    await p.goto(lobby);
    await expect(p.getByRole("heading", { name: "Times" })).toBeVisible();
    await expect(p.getByRole("button", { name: "Confirmar times" })).toHaveCount(0);
    await org.getByRole("button", { name: "Confirmar times" }).click();
    await expect(org.getByRole("heading", { name: "Veto de mapas" })).toBeVisible();
  });

  await test.step("veto: o ban preso de uma vez que passou não vale na vez seguinte", async () => {
    const vez = org.getByText(/^Vez do Time /);
    /** Página do capitão da vez, já com os botões na tela. */
    const daVez = async (nick: string) => {
      const p = pageOf(nick);
      await p.goto(lobby);
      await expect(p.getByRole("button", { name: /^Banir / }).first()).toBeVisible();
      return p;
    };
    const [c1, c2] = (await vez.textContent())!.startsWith(`Vez do Time ${players[0].nick}:`)
      ? [players[0].nick, squad[0].nick]
      : [squad[0].nick, players[0].nick];
    // Na segunda aba do capitão da vez, o toque em Banir fica preso no caminho.
    const slow = await pageOf(c1).context().newPage();
    await slow.goto(lobby);
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    let stuck = false;
    await slow.route("**/lobbies/*", async (route) => {
      if (route.request().method() === "POST" && route.request().postData()?.includes("mapId")) {
        stuck = true;
        await held;
      }
      await route.continue();
    });
    const lateBan = slow.getByRole("button", { name: /^Banir / }).last();
    const lateName = (await lateBan.getAttribute("aria-label"))!;
    await lateBan.click();
    await expect.poll(() => stuck).toBe(true);
    // A vez dele e a do outro capitão passam, e volta a ser a vez dele.
    for (const nick of [c1, c2]) {
      const p = await daVez(nick);
      await p.getByRole("button", { name: /^Banir / }).first().click();
      await expect(p.getByText("Aguardando o capitão.", { exact: false })).toBeVisible();
    }
    release();
    await expect(slow.getByText("Esta jogada chegou atrasada", { exact: false })).toBeVisible();
    // Só os dois bans de verdade valeram; o mapa do pedido preso segue livre.
    const again = await daVez(c1);
    await expect(again.getByText(/^banido por /)).toHaveCount(2);
    await expect(again.getByRole("button", { name: lateName })).toBeVisible();
    await slow.close();
    await org.goto(lobby);
  });

  await test.step("capitães fazem o veto do MD1", async () => {
    await playVeto(org, pageOf, lobby);
    await expect(org.getByRole("heading", { name: "Mapas da partida" })).toBeVisible();
    // MD1 com pool de 10 mapas: 9 bans alternados, sobra 1 mapa (o decider).
    await expect(org.getByText(/^banido por /)).toHaveCount(9);
    await expect(org.locator("ol strong")).toHaveCount(1);
  });

  await test.step("organizador lança o placar e encerra", async () => {
    await org.goto(lobby);
    await org.locator("#a-1").fill("13");
    await org.locator("#b-1").fill("9");
    await org.getByRole("button", { name: "Salvar" }).click();
    await expect(org.getByText(/^Vencedor: Time /)).toBeVisible();
    await org.getByRole("button", { name: "Encerrar partida" }).click();
    const pergunta = org.getByRole("dialog", { name: "Encerrar a partida?" });
    await expect(pergunta).toContainText(/ 13 x 9 /);
    await expect(pergunta).toContainText("O RP de todos muda na hora.");
    // Voltar não encerra nada.
    await pergunta.getByRole("button", { name: "Voltar" }).click();
    await expect(pergunta).toBeHidden();
    await expect(org.getByText(/^Vencedor: Time /)).toBeVisible();
    await org.getByRole("button", { name: "Encerrar partida" }).click();
    await org.getByRole("button", { name: "Sim, encerrar" }).click();
    await expect(org.getByText(/^Vitória do Time /)).toBeVisible();
    // Tabela de ratings: lê quem ganhou (variação positiva maior) e quem perdeu.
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
    const item = p.locator('main a[href^="/partidas/"]').first();
    // O placar do cartão vem com o lado de quem está vendo primeiro.
    await expect(item).toContainText(/13\s*:\s*9|9\s*:\s*13/);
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
    // "Confirmar todos" (RH-BL-3): pede confirmação e confirma os 9 numa vez.
    await org.getByRole("button", { name: "Confirmar todos que faltam (9)" }).click();
    await org.getByRole("button", { name: "Sim, confirmar todos" }).click();
    await expect(org.getByText("10/10 confirmaram")).toBeVisible();
    await montarTimes(org);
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
    await org.getByRole("button", { name: "Sim, encerrar" }).click();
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
    await expect(p.locator('main a[href^="/partidas/"]')).toHaveCount(2);
  });
});

test("treino: mesmo fluxo, mas ranking e temporada não mudam", async () => {
  let lobby = "";

  await test.step("organizador cria o lobby marcado como treino", async () => {
    lobby = await createLobby(org, "bo1", { practice: true });
    await expect(org.locator("main section:has(h1)").getByText("Treino", { exact: true })).toBeVisible();
    await expect(org.getByText(/não mexe em RP, ranking/).first()).toBeVisible();
    await org.goto("/lobbies");
    await expect(org.locator(`main a[href="${lobby}"]`)).toContainText("Treino");
  });

  await test.step("lota, todos confirmam, times e sorteio de mapa", async () => {
    await fillLobby(others(), lobby);
    await org.goto(lobby);
    await org.getByRole("button", { name: "Estou pronto" }).click();
    for (const p of squad) {
      await org.getByRole("button", { name: `Confirmar presença de ${p.nick}` }).click();
      await expect(org.getByRole("button", { name: `Confirmar presença de ${p.nick}` })).toHaveCount(0);
    }
    await montarTimes(org);
    await org.getByRole("button", { name: "Confirmar times" }).click();
    await org.getByRole("button", { name: "Sortear mapa" }).click();
    await expect(org.locator("ol strong")).toHaveCount(1);
  });

  await test.step("placar e encerramento sem rating", async () => {
    await org.goto(lobby);
    await org.locator("#a-1").fill("13");
    await org.locator("#b-1").fill("3");
    await org.getByRole("button", { name: "Salvar" }).click();
    await expect(org.getByText(/É treino: o RP não muda\./)).toBeVisible();
    await org.getByRole("button", { name: "Encerrar partida" }).click();
    await org.getByRole("button", { name: "Sim, encerrar" }).click();
    await expect(org.getByText(/^Vitória do Time /)).toBeVisible();
    await expect(org.getByText("Treino: não mexeu em RP, ranking nem temporada.")).toBeVisible();
    await expect(org.locator("table thead")).not.toContainText("Variação");
    // Treino não tem atalho de abandono (não gera falta).
    await expect(org.getByText("Alguém abandonou a partida?")).toHaveCount(0);
  });

  await test.step("ranking e temporada continuam com 2 jogos; histórico marca o treino", async () => {
    const p = others()[2];
    await p.goto("/ranking");
    const rows = p.locator("table tbody tr");
    await expect(rows).toHaveCount(10);
    for (const r of await rows.all()) expect((await r.locator("td").nth(3).textContent())?.trim()).toBe("2");
    await p.goto("/temporadas");
    await expect(p.getByText(/Ainda sem 5 partidas:/)).toContainText(`${players[1].nick} (2)`);
    await p.goto("/partidas");
    await expect(p.locator('main a[href^="/partidas/"]')).toHaveCount(3);
    const first = p.locator('main a[href^="/partidas/"]').first();
    await expect(first).toContainText("Treino");
    await expect(first).toContainText(/13\s*:\s*3|3\s*:\s*13/);
    await p.goto("/partidas?tipo=treino");
    await expect(p.locator('main a[href^="/partidas/"]')).toHaveCount(1);
    await p.goto("/partidas?tipo=valendo");
    await expect(p.locator('main a[href^="/partidas/"]')).toHaveCount(2);
  });
});

test("fila de espera: quem não faz check-in sai, leva advertência e o 1º da fila sobe", async () => {
  let lobby = "";
  const late = squad[8];

  await test.step("lobby lota e o 11º vai para a fila", async () => {
    lobby = await createLobby(org, "bo1");
    await fillLobby(others(), lobby);
    const r = pageOf(reserve.nick);
    await r.goto(lobby);
    await r.getByRole("button", { name: "Entrar na fila de espera" }).click();
    await expect(r.getByText("Você é o 1º da fila.", { exact: false })).toBeVisible();
    // Na fila não aparece o check-in nem o servidor.
    await expect(r.getByRole("button", { name: "Estou pronto" })).toHaveCount(0);
  });

  await test.step(`todos confirmam menos ${late.nick}, e o prazo dele acaba`, async () => {
    await org.goto(lobby);
    await org.getByRole("button", { name: "Estou pronto" }).click();
    for (const p of squad.slice(0, 8)) {
      await org.getByRole("button", { name: `Confirmar presença de ${p.nick}` }).click();
      await expect(org.getByRole("button", { name: `Confirmar presença de ${p.nick}` })).toHaveCount(0);
    }
    await expect(org.getByText(`Falta confirmar: ${late.nick}.`)).toBeVisible();
    // Sem esperar 5 minutos: adianta o relógio do prazo direto no banco local.
    const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
    try {
      await sql`
        update lobby_players set checkin_due_at = now() - interval '1 minute'
        where lobby_id = ${lobby.split("/").pop()!}
          and player_id = (select id from players where nickname = ${late.nick})`;
    } finally {
      await sql.end();
    }
  });

  await test.step("ao abrir o lobby: atrasado sai, reserva sobe e confirma", async () => {
    await org.goto(lobby);
    await expect(org.getByText(`Falta confirmar: ${reserve.nick}.`)).toBeVisible();
    await expect(org.getByRole("heading", { name: "Fila de espera" })).toHaveCount(0);
    const r = pageOf(reserve.nick);
    await r.goto(lobby);
    await r.getByRole("button", { name: "Estou pronto" }).click();
    await expect(r.getByText("Presença confirmada. Aguarde os outros.")).toBeVisible();
    await org.goto(lobby);
    await expect(org.getByText("Todo mundo confirmou.")).toBeVisible();
    await expect(org.getByRole("button", { name: "Montar times" })).toBeVisible();
  });

  await test.step("a falta tira comprometimento no perfil e aparece no painel", async () => {
    const lp = pageOf(late.nick);
    await lp.goto("/perfil");
    const box = lp.getByRole("heading", { name: "Nível de Comprometimento" }).locator("..");
    await expect(box).toContainText("90");
    await expect(box).toContainText("Não confirmou presença no check-in");
    await lp.goto(lobby);
    // Ninguém é suspenso: ele ainda pode entrar na fila.
    await expect(lp.getByRole("button", { name: "Entrar na fila de espera" })).toBeVisible();
    await org.goto("/admin/comprometimento");
    const item = org.locator("li", { has: org.locator("span.font-semibold", { hasText: late.nick }) });
    await expect(item).toHaveCount(1);
    await expect(item).toContainText("−10");
    await expect(item).toContainText("Não confirmou presença no check-in");
    await expect(item).toContainText("por sistema (check-in)");
  });

  await test.step("sininho: reserva viu a vaga, atrasado viu a falta", async () => {
    const r = pageOf(reserve.nick);
    await r.goto("/lobbies");
    const bell = r.getByRole("button", { name: /^Avisos, \d+ não lidos?$/ });
    await expect(bell).toBeVisible();
    await bell.click();
    const panel = r.getByRole("dialog", { name: "Avisos" });
    await expect(panel.getByText("Abriu vaga: você saiu da fila")).toBeVisible();
    await expect(panel.getByText("Lobby lotado: confirme presença").first()).toBeVisible();
    // Abrir o sininho marca tudo como lido.
    await expect(r.getByRole("button", { name: "Avisos", exact: true })).toBeVisible();
    const lp = pageOf(late.nick);
    await lp.goto("/avisos");
    await expect(lp.getByText("Comprometimento −10")).toBeVisible();
    // Ninguém vê aviso de outro: o organizador não recebeu o aviso da falta.
    await org.goto("/avisos");
    await expect(org.getByText("Comprometimento −10")).toHaveCount(0);
  });

  await test.step("organizador cancela o lobby", async () => {
    await org.goto(lobby);
    await org.getByRole("button", { name: "Cancelar este lobby" }).click();
    await org.getByRole("button", { name: "Sim, cancelar" }).click();
    await expect(org.getByText(/^Cancelado/)).toBeVisible();
    await expect(org.getByRole("button", { name: "Estou pronto" })).toHaveCount(0);
    const r = pageOf(reserve.nick);
    await r.goto("/avisos");
    await expect(r.getByText("Lobby cancelado")).toBeVisible();
  });
});

test("timer do veto: capitão some e o sistema bane sozinho", async () => {
  let lobby = "";
  const lobbyId = () => lobby.split("/").pop()!;
  /** Adianta o relógio da vez atual do veto direto no banco local. */
  const shiftTurn = async (secondsAgo: number) => {
    const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
    try {
      await sql`
        update matches set veto_turn_started_at = now() - make_interval(secs => ${secondsAgo})
        where lobby_id = ${lobbyId()}`;
    } finally {
      await sql.end();
    }
  };

  await test.step("lobby lota, todos confirmam e os times saem", async () => {
    lobby = await createLobby(org, "bo1");
    await fillLobby(others(), lobby);
    await org.goto(lobby);
    await org.getByRole("button", { name: "Estou pronto" }).click();
    for (const p of squad) {
      await org.getByRole("button", { name: `Confirmar presença de ${p.nick}` }).click();
      await expect(org.getByRole("button", { name: `Confirmar presença de ${p.nick}` })).toHaveCount(0);
    }
    await montarTimes(org);
    await org.getByRole("button", { name: "Confirmar times" }).click();
    await expect(org.getByRole("heading", { name: "Veto de mapas" })).toBeVisible();
  });

  await test.step("contador aparece para todos e o organizador escolhe o tempo", async () => {
    await expect(org.getByTestId("veto-timer")).toBeVisible();
    await expect(org.getByLabel("Tempo por jogada:")).toHaveValue("30");
    await org.getByLabel("Tempo por jogada:").selectOption("20");
    await org.getByRole("button", { name: "Aplicar" }).click();
    await expect(org.getByLabel("Tempo por jogada:")).toHaveValue("20");
    // Jogador comum vê o contador mas não o controle.
    const p = others()[0];
    await p.goto(lobby);
    await expect(p.getByTestId("veto-timer")).toBeVisible();
    await expect(p.getByLabel("Tempo por jogada:")).toHaveCount(0);
  });

  await test.step("a vez acaba com a página aberta: a tela atualiza e mostra o ban automático", async () => {
    // 1ª vez = 20 s + 60 s de bônus. Deixa só uns 3 s sobrando.
    await shiftTurn(77);
    await org.goto(lobby);
    await expect(org.getByText("(tempo esgotado)", { exact: false })).toHaveCount(0);
    // Sem recarregar: o contador zera e pede a página de novo ao servidor.
    await expect(org.getByText("(tempo esgotado)", { exact: false })).toHaveCount(1, { timeout: 20_000 });
  });

  await test.step("ninguém volta: o veto termina sozinho e a partida fica em jogo", async () => {
    await shiftTurn(600);
    await org.goto(lobby);
    await expect(org.getByRole("heading", { name: "Mapas da partida" })).toBeVisible();
    // Pool de 10 mapas: 9 bans automáticos até sobrar 1.
    await expect(org.getByText("(tempo esgotado)", { exact: false })).toHaveCount(9);
    await expect(org.getByTestId("veto-timer")).toHaveCount(0);
  });

  await test.step("organizador cancela o lobby", async () => {
    await org.getByRole("button", { name: "Cancelar este lobby" }).click();
    await org.getByRole("button", { name: "Sim, cancelar" }).click();
    await expect(org.getByText(/^Cancelado/)).toBeVisible();
  });
});
