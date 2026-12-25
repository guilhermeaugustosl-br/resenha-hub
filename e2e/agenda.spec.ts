import { devices, expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { addDays, agendaHref, brNow, lastOpenDay, weekOf } from "../src/lib/agenda";
import { E2E_PASSWORD } from "./support/db.mjs";
import { login, players } from "./support/flow";

// Agenda de disponibilidade (substitui a enquete "Mix hj" do WhatsApp):
// marcar/desmarcar, bater 10, organizador abre o lobby do horário e quem
// marcou recebe o aviso para entrar (marcar não garante vaga).
/** Botão de um horário na grade "Escolher horários". */
const cell = (p: Page, hour: number) => p.getByRole("group", { name: "Escolher horários" }).getByRole("button", { name: new RegExp(`^${hour}h`) });
const save = (p: Page) => p.getByRole("region", { name: "Mudanças não salvas" }).getByRole("button", { name: "Salvar" });
const rowOf = (p: Page, hour: number) => p.locator(`[id="${hour}h"] button[aria-expanded]`);

test("agenda: marca horário, bate 10 e o lobby do horário avisa quem marcou", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const [org, bala, ...resto] = players;
  try {
    // Amanhã, para o teste não depender da hora em que roda.
    const [{ day }] = await sql`select ((now() at time zone 'America/Sao_Paulo')::date + 1)::text as day`;
    const ids = await sql`select id, nickname from players`;
    const id = (nick: string) => ids.find((r) => r.nickname === nick)!.id;
    await sql`delete from availability_votes`;

    const p = await login(browser, bala);
    await p.goto(`/agenda?dia=${day}`);
    await expect(p.getByRole("heading", { name: "Mix amanhã" })).toBeVisible();
    // Marcação de um horário só, pelo cartão.
    await rowOf(p, 21).click();
    await p.getByRole("button", { name: "Marcar 21h" }).click();
    // A marcação aparece na hora (otimista); o botão volta a ficar ativo quando o servidor gravou.
    await expect(p.getByRole("button", { name: "Desmarcar 21h" })).toBeEnabled();
    await p.reload();
    await rowOf(p, 21).click();
    await p.getByRole("button", { name: "Desmarcar 21h" }).click();
    await expect(p.getByRole("button", { name: "Marcar 21h" })).toBeEnabled();

    // 9 marcam 20h direto no banco; Bala é o 10º pela tela.
    for (const r of resto.slice(0, 9)) await sql`insert into availability_votes (day, hour, player_id) values (${day}, 20, ${id(r.nick)})`;
    await p.reload();
    await cell(p, 20).click();
    await save(p).click();
    await expect(cell(p, 20)).toBeEnabled();
    await expect(p.getByText("Mínimo atingido")).toBeVisible();
    // Jogador comum não abre lobby nem vê o painel do organizador.
    await expect(p.getByRole("region", { name: "Central de organização" })).toHaveCount(0);
    await expect(p.getByRole("link", { name: /Abrir lobby/ })).toHaveCount(0);

    // Organizador recebe o aviso e abre o lobby com o horário preenchido.
    const o = await login(browser, org);
    const [aviso] = await sql`select title from notifications where player_id = ${id(org.nick)} and kind = 'agenda_full'`;
    expect(aviso.title).toContain("às 20h");
    await o.goto(`/agenda?dia=${day}`);
    const painel = o.getByRole("region", { name: "Central de organização" });
    await expect(painel.getByRole("list", { name: "Lobbies para abrir" }).getByRole("listitem")).toHaveCount(1);
    // O cartão do horário, onde o aviso cai, tem a mesma ação.
    await rowOf(o, 20).click();
    await expect(o.locator('[id="20h-detalhes"]').getByRole("link", { name: "Abrir lobby das 20h" })).toBeVisible();
    await expect(painel.getByText("10 interessados")).toBeVisible();
    await painel.getByRole("link", { name: "Abrir lobby das 20h" }).click();
    await expect(o.getByLabel(/Dia e hora/)).toHaveValue(`${day}T20:00`);
    await o.getByLabel(/Eu vou jogar/).uncheck();
    await o.getByRole("button", { name: "Criar lobby" }).click();
    await o.waitForURL(/\/lobbies\/[0-9a-f-]{36}$/);

    // Quem marcou recebe o aviso próprio; marcar não colocou ninguém no lobby.
    const [n] = await sql`select title, body, href from notifications where player_id = ${id(bala.nick)} and kind = 'lobby_open' order by id desc limit 1`;
    expect(n.title).toContain("das 20h");
    expect(n.body).toContain("não garante vaga");
    await p.goto(`/agenda?dia=${day}`);
    // Quem marcou e quem entrou no lobby são números separados, cada um com o seu nome.
    await p.getByRole("button", { name: /^20h Lobby aberto 0\/10 no lobby.*10 marcaram$/ }).click();
    const lobby20 = p.getByRole("region", { name: "Lobby das 20h" });
    await expect(lobby20.getByText("0/10 no lobby · 10 vagas livres")).toBeVisible();
    await expect(lobby20.getByText("disputar sua vaga")).toBeVisible();
    await o.goto(`/agenda?dia=${day}`);
    await expect(painel.getByRole("link", { name: /^20h 10 vagas 0\/10 no lobby.*Ver lobby/ })).toBeVisible();
    await expect(painel.getByRole("link", { name: /Abrir lobby/ })).toHaveCount(0);
    await lobby20.getByRole("link", { name: "Entrar no lobby" }).click();
    await expect(p.getByRole("button", { name: "Entrar no lobby" })).toBeVisible();

    // Registro dos votos: num dia que já passou, os horários estão fechados e
    // cada voto mostra dia e hora (Brasília) para conferência.
    const [{ ontem }] = await sql`select ((now() at time zone 'America/Sao_Paulo')::date - 1)::text as ontem`;
    await sql`insert into availability_votes (day, hour, player_id, created_at)
      values (${ontem}, 20, ${id(bala.nick)}, (${ontem}::date + time '18:30:15') at time zone 'America/Sao_Paulo'),
             (${ontem}, 20, ${id(resto[0].nick)}, (${ontem}::date + time '19:58:07') at time zone 'America/Sao_Paulo')`;
    await p.goto(`/agenda?dia=${ontem}`);
    await expect(p.getByRole("heading", { name: "Mix ontem" })).toBeVisible();
    // Dia que passou: sem grade e sem botão de marcar.
    await expect(p.getByRole("group", { name: "Escolher horários" })).toHaveCount(0);
    await rowOf(p, 20).click();
    await expect(p.getByRole("button", { name: /marcar 20h/i })).toHaveCount(0);
    const dm = `${ontem.slice(8, 10)}/${ontem.slice(5, 7)}`;
    await expect(p.getByText("Registro dos votos · fechou às 20h")).toBeVisible();
    await expect(p.getByText(`${dm} às 18:30:15`)).toBeVisible();
    await expect(p.getByText(`${dm} às 19:58:07`)).toBeVisible();
    if (process.env.E2E_SHOTS) await p.setViewportSize({ width: 390, height: 844 });
    if (process.env.E2E_SHOTS) await p.screenshot({ path: `${process.env.E2E_SHOTS}/registro-votos.png` });
  } finally {
    // Não deixa lobby aberto para os outros fluxos.
    await sql`update lobbies set status = 'cancelled' where scheduled_at is not null and status = 'open'`;
    await sql`delete from availability_votes`;
    await sql.end();
  }
});

test("agenda: escolher vários e salvar de uma vez, e copiar para amanhã, no celular", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const [, bala, cacau] = players;
  try {
    const [{ hoje, amanha }] = await sql`select (now() at time zone 'America/Sao_Paulo')::date::text as hoje,
      ((now() at time zone 'America/Sao_Paulo')::date + 1)::text as amanha`;
    const ids = await sql`select id, nickname from players`;
    const id = (nick: string) => ids.find((r) => r.nickname === nick)!.id;
    await sql`delete from availability_votes`;
    const votes = async (nick: string) =>
      (await sql`select hour from availability_votes where day = ${amanha} and player_id = ${id(nick)} order by hour`).map((r) => r.hour);
    await sql`insert into availability_votes (day, hour, player_id) values (${amanha}, 20, ${id(cacau.nick)})`;

    const p = await (await browser.newContext({ ...devices["Pixel 7"], locale: "pt-BR" })).newPage();
    await p.goto("/login");
    await p.getByLabel("E-mail", { exact: true }).fill(bala.email);
    await p.getByLabel("Senha", { exact: true }).fill(E2E_PASSWORD);
    await p.getByRole("button", { name: "Entrar" }).click();
    await p.waitForURL((u) => u.pathname === "/");
    await p.goto(`/agenda?dia=${amanha}`);
    const resumo = p.getByRole("region", { name: "Meus horários" });

    // Sem nada marcado hoje, não oferece copiar.
    await expect(resumo.getByText("Você ainda não marcou nenhum horário.")).toBeVisible();
    await expect(p.getByRole("button", { name: "Copiar para amanhã" })).toHaveCount(0);

    // Copiar soma ao que já está marcado amanhã, sem tirar nada.
    await sql`insert into availability_votes (day, hour, player_id) values
      (${hoje}, 18, ${id(bala.nick)}), (${hoje}, 20, ${id(bala.nick)}), (${hoje}, 21, ${id(bala.nick)}), (${amanha}, 15, ${id(bala.nick)})`;
    await p.reload();
    await expect(p.getByText("Você marcou 18h, 20h e 21h hoje. Quer repetir esses horários amanhã?")).toBeVisible();
    expect(await votes(bala.nick)).toEqual([15]);
    await p.getByRole("button", { name: "Copiar para amanhã" }).click();
    await expect(resumo.getByText("Você marcou 4 horários: 15h, 18h, 20h e 21h.")).toBeVisible();
    await expect(p.getByRole("button", { name: "Copiar para amanhã" })).toHaveCount(0);
    await expect.poll(() => votes(bala.nick)).toEqual([15, 18, 20, 21]);

    // Todos: só muda a seleção. Descartar volta ao que está salvo, sem gravar nada.
    const barra = p.getByRole("region", { name: "Mudanças não salvas" });
    await expect(barra).toHaveCount(0);
    await resumo.getByRole("button", { name: "Todos", exact: true }).click();
    await expect(barra.getByText("5 mudanças sem salvar")).toBeVisible();
    await expect(resumo.getByText("Você marcou 4 horários")).toBeVisible();
    expect(await votes(bala.nick)).toHaveLength(4);
    await barra.getByRole("button", { name: "Descartar" }).click();
    await expect(barra).toHaveCount(0);

    // Vários de uma vez: marca dois e tira um, e salva numa ação só.
    for (const h of [22, 23, 15]) await cell(p, h).click();
    await expect(cell(p, 22)).toHaveAccessibleName(/não salvo/);
    await expect(cell(p, 15)).toHaveAttribute("aria-pressed", "false");
    // Trocar de dia e voltar não perde a seleção.
    if (weekOf(hoje).includes(amanha)) {
      const faixa = p.getByRole("navigation", { name: "Semana" });
      await faixa.locator(`ul a[href="${agendaHref(hoje)}"]`).click();
      await expect(p.getByRole("heading", { name: "Mix hoje" })).toBeVisible();
      await expect(barra).toHaveCount(0);
      await faixa.locator(`ul a[href="/agenda?dia=${amanha}"]`).click();
      await expect(p.getByRole("heading", { name: "Mix amanhã" })).toBeVisible();
    }
    await expect(barra.getByText("3 mudanças sem salvar")).toBeVisible();
    await save(p).click();
    await expect(barra).toHaveCount(0);
    await expect(resumo.getByText("Você marcou 5 horários: 18h, 20h, 21h, 22h e 23h.")).toBeVisible();
    await expect.poll(() => votes(bala.nick)).toEqual([18, 20, 21, 22, 23]);

    // Limpar: só os meus.
    await resumo.getByRole("button", { name: "Limpar" }).click();
    await save(p).click();
    await expect(resumo.getByText("Você ainda não marcou nenhum horário.")).toBeVisible();
    await expect.poll(() => votes(bala.nick)).toEqual([]);
    expect(await votes(cacau.nick)).toEqual([20]);

    // Nada sobra para o lado, do celular estreito ao computador.
    for (const width of [320, 375, 412, 768, 1280]) {
      await p.setViewportSize({ width, height: 800 });
      expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), `sobra em ${width}`).toBeLessThanOrEqual(0);
    }
  } finally {
    await sql`delete from availability_votes`;
    await sql.end();
  }
});

test("sem internet: a Agenda e o sininho avisam e a página continua no lugar", async ({ browser }) => {
  const p = await login(browser, players[1]);
  await p.goto(`/agenda?dia=${addDays(brNow().day, 1)}`);
  await expect(p.getByRole("heading", { name: "Mix amanhã" })).toBeVisible();
  await p.context().setOffline(true);
  await cell(p, 20).click();
  await save(p).click();
  await expect(p.getByText("Não deu para falar com o site.")).toBeVisible();
  // Não foi gravado: o resumo não conta, e a seleção continua ali para tentar de novo.
  await expect(p.getByText("Você ainda não marcou nenhum horário.")).toBeVisible();
  await expect(cell(p, 20)).toHaveAccessibleName(/não salvo/);
  await p.getByRole("button", { name: /^Avisos/ }).click();
  const avisos = p.getByRole("dialog", { name: "Avisos" });
  await expect(avisos.getByText("Não deu para carregar os avisos.")).toBeVisible();
  await expect(avisos.getByRole("button", { name: "Tentar de novo" })).toBeVisible();

  await p.context().setOffline(false);
  // Voltou a internet: o sininho carrega sozinho.
  await expect(avisos.getByText("Não deu para carregar os avisos.")).toHaveCount(0);
  await p.keyboard.press("Escape");
  await save(p).click();
  await expect(p.getByText("Você marcou 1 horário: 20h.")).toBeVisible();
  await expect(p.getByText("Não deu para falar com o site.")).toHaveCount(0);
  await cell(p, 20).click();
  await save(p).click();
  await expect(p.getByText("Você ainda não marcou nenhum horário.")).toBeVisible();
  await p.context().close();
});

test("cartões: abrem um por vez, sem a lista pular, pelo teclado e pelo endereço do aviso", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const [, bala, ...resto] = players;
  const amanha = addDays(brNow().day, 1);
  try {
    const ids = await sql`select id, nickname from players`;
    const id = (nick: string) => ids.find((r) => r.nickname === nick)!.id;
    await sql`delete from availability_votes`;
    for (const r of resto.slice(0, 9)) for (const hour of [16, 20]) await sql`insert into availability_votes (day, hour, player_id) values (${amanha}, ${hour}, ${id(r.nick)})`;

    const p = await login(browser, bala);
    await p.setViewportSize({ width: 375, height: 700 });
    await p.goto(`/agenda?dia=${amanha}`);
    const card = (hour: number) => p.locator(`[id="${hour}h"] button[aria-expanded]`);
    // Tudo começa recolhido.
    await expect(p.locator('li button[aria-expanded="true"]')).toHaveCount(0);
    await expect(card(16)).toHaveAccessibleName(/^16h Falta 1 pessoa 9\/10 marcaram/);

    await card(16).click();
    await expect(p.locator("#\\31 6h-detalhes").getByText(resto[0].nick, { exact: true })).toBeVisible();
    // Abrir outro fecha o primeiro, e o cartão tocado fica onde estava.
    await card(20).evaluate((el) => el.scrollIntoView({ block: "center" }));
    // Espera o cartão terminar de surgir (`surgir.tsx`) para medir onde ele fica.
    await expect.poll(() => p.evaluate(() => document.getAnimations().filter((a) => (a as CSSAnimation).animationName === "rh-surge" && a.playState !== "finished").length)).toBe(0);
    const antes = (await card(20).boundingBox())!.y;
    await card(20).click();
    await expect(card(20)).toHaveAttribute("aria-expanded", "true");
    await expect(card(16)).toHaveAttribute("aria-expanded", "false");
    await p.waitForTimeout(300);
    expect(Math.abs((await card(20).boundingBox())!.y - antes)).toBeLessThan(3);

    // Marcar com o cartão aberto já mostra a pessoa na lista.
    await p.getByRole("button", { name: "Marcar 20h" }).click();
    await expect(p.locator("#\\32 0h-detalhes").getByText("10 interessados")).toBeVisible();
    await expect(p.locator("#\\32 0h-detalhes").getByText("um organizador pode abrir o lobby")).toBeVisible();

    // Teclado: Enter fecha e o foco continua no cartão.
    await card(20).focus();
    await p.keyboard.press("Enter");
    await expect(card(20)).toHaveAttribute("aria-expanded", "false");
    await expect(card(20)).toBeFocused();

    // Ninguém marcou: abre do mesmo jeito.
    await card(23).click();
    await expect(p.getByText("Ninguém marcou ainda. Seja a primeira pessoa.")).toBeVisible();

    // O aviso do organizador leva a `#20h`: já chega aberto.
    await p.goto("/");
    await p.goto(`/agenda?dia=${amanha}#20h`);
    await expect(card(20)).toHaveAttribute("aria-expanded", "true");
    await p.context().close();
  } finally {
    await sql`delete from availability_votes`;
    await sql.end();
  }
});

test("filtros: todos, meus e prontos, e mais procurados primeiro, sem recarregar", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const [org, bala, ...resto] = players;
  const amanha = addDays(brNow().day, 1);
  try {
    const ids = await sql`select id, nickname from players`;
    const id = (nick: string) => ids.find((r) => r.nickname === nick)!.id;
    await sql`delete from availability_votes`;
    const vote = async (hour: number, nicks: string[]) => {
      for (const n of nicks) await sql`insert into availability_votes (day, hour, player_id) values (${amanha}, ${hour}, ${id(n)})`;
    };
    await vote(17, [bala.nick]);
    await vote(19, resto.slice(0, 5).map((r) => r.nick));
    await vote(21, [org.nick, bala.nick, ...resto.slice(0, 8).map((r) => r.nick)]);

    const p = await login(browser, bala);
    await p.goto(`/agenda?dia=${amanha}`);
    const shown = () => p.locator("main li[id$=h]").evaluateAll((els) => els.map((e) => e.id));
    const filtros = p.getByRole("group", { name: "Filtrar horários" });
    expect(await shown()).toHaveLength(9);
    let recargas = 0;
    p.on("request", (r) => r.url().includes("/agenda") && !r.headers()["next-router-prefetch"] && recargas++);

    await filtros.getByRole("button", { name: "Meus 2" }).click();
    expect(await shown()).toEqual(["17h", "21h"]);
    await filtros.getByRole("button", { name: "Prontos 1" }).click();
    expect(await shown()).toEqual(["21h"]);
    await filtros.getByRole("button", { name: "Todos 9" }).click();
    await p.getByRole("button", { name: "Mais procurados" }).click();
    expect((await shown()).slice(0, 4)).toEqual(["21h", "19h", "17h", "15h"]);
    await p.getByRole("button", { name: "Mais procurados" }).click();
    expect(recargas).toBe(0);

    // Desmarcar pelo cartão tira o horário de "Meus" e atualiza o número.
    await filtros.getByRole("button", { name: "Meus 2" }).click();
    await rowOf(p, 17).click();
    await p.getByRole("button", { name: "Desmarcar 17h" }).click();
    await expect(filtros.getByRole("button", { name: "Meus 1" })).toBeVisible();
    await expect.poll(shown).toEqual(["21h"]);
    await expect.poll(async () => (await sql`select count(*)::int as n from availability_votes where player_id = ${id(bala.nick)}`)[0].n).toBe(1);
    await cell(p, 21).click();
    await save(p).click();
    await expect(p.getByText("Você não marcou nenhum horário neste dia.")).toBeVisible();
    await p.context().close();
  } finally {
    await sql`delete from availability_votes`;
    await sql.end();
  }
});

test("na hora cheia a Agenda se atualiza sozinha, para o horário aparecer fechado", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const amanha = addDays(brNow().day, 1);
  try {
    await sql`delete from availability_votes`;
    const p = await login(browser, players[1]);
    const HOUR = 3_600_000;
    await p.clock.install({ time: Math.ceil(Date.now() / HOUR) * HOUR - 5000 });
    await p.goto(`/agenda?dia=${amanha}`);
    const linha = p.locator('[id="20h"]');
    await expect(linha.getByText("Ninguém marcou")).toBeVisible();
    await sql`insert into availability_votes (day, hour, player_id) select ${amanha}, 20, id from players where nickname = ${players[2].nick}`;
    await p.clock.runFor(8000);
    await expect(linha.getByText("Faltam 9 pessoas")).toBeVisible();
    await p.context().close();
  } finally {
    await sql`delete from availability_votes`;
    await sql.end();
  }
});

test("grade: recarregar não perde a escolha, e dois aparelhos não desfazem o voto um do outro", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const bala = players[1];
  const amanha = addDays(brNow().day, 1);
  const barra = (p: Page) => p.getByRole("region", { name: "Mudanças não salvas" });
  const votos = async () =>
    (await sql`select hour from availability_votes v join players p on p.id = v.player_id where day = ${amanha} and nickname = ${bala.nick} order by hour`).map((r) => r.hour);
  try {
    await sql`delete from availability_votes`;
    const [a, b] = [await login(browser, bala), await login(browser, bala)];
    a.on("dialog", (d) => d.accept());
    for (const p of [a, b]) await p.goto(`/agenda?dia=${amanha}`);

    // Recarregar com a escolha pendente: ela continua ali, e nada foi gravado.
    await cell(a, 18).click();
    await a.reload();
    await expect(barra(a)).toContainText("1 mudança sem salvar");
    expect(await votos()).toEqual([]);

    // Os dois salvam por cima: os pedidos se somam.
    await cell(b, 22).click();
    await Promise.all([save(a).click(), save(b).click()]);
    await expect.poll(votos).toEqual([18, 22]);

    // O outro aparelho marcou 16h; nesta tela atrasada, "Marcar 16h" mantém marcado.
    await rowOf(a, 16).click();
    await rowOf(b, 16).click();
    await b.getByRole("button", { name: "Marcar 16h", exact: true }).click();
    await expect.poll(votos).toEqual([16, 18, 22]);
    await a.getByRole("button", { name: "Marcar 16h", exact: true }).click();
    await expect(a.getByRole("button", { name: "Desmarcar 16h" })).toBeEnabled();
    expect(await votos()).toEqual([16, 18, 22]);

    // Tocar e voltar atrás não deixa pedido escondido contra o voto que chegou depois.
    await cell(a, 20).click();
    await cell(a, 20).click();
    await cell(b, 20).click();
    await save(b).click();
    await expect.poll(votos).toEqual([16, 18, 20, 22]);
    await a.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(cell(a, 20)).toHaveAttribute("aria-pressed", "true");
    await expect(barra(a)).toHaveCount(0);
    await a.context().close();
    await b.context().close();
  } finally {
    await sql`delete from availability_votes`;
    await sql.end();
  }
});

test("semana: escolhe o dia, troca de semana e mostra o movimento de cada dia, no celular", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const [org, bala, ...resto] = players;
  const { day: hoje } = brNow();
  const [ontem, amanha] = [addDays(hoje, -1), addDays(hoje, 1)];
  const passada = addDays(hoje, -7);
  try {
    const ids = await sql`select id, nickname from players`;
    const id = (nick: string) => ids.find((r) => r.nickname === nick)!.id;
    await sql`delete from availability_votes`;
    const vote = (day: string, hour: number, nicks: string[]) =>
      Promise.all(nicks.map((n) => sql`insert into availability_votes (day, hour, player_id) values (${day}, ${hour}, ${id(n)})`));
    await vote(amanha, 20, [org.nick, bala.nick, ...resto.slice(0, 8).map((r) => r.nick)]);
    await vote(amanha, 21, [bala.nick]);
    await vote(passada, 20, resto.slice(0, 6).map((r) => r.nick));

    const p = await login(browser, bala);
    await p.setViewportSize({ width: 375, height: 800 });
    const faixa = p.getByRole("navigation", { name: "Semana" });
    const dia = (d: string) => faixa.locator(`ul a[href="${agendaHref(d)}"]`);
    // Depois das 23h a Agenda abre em amanhã: escolhe o dia pelo endereço.
    await p.goto(`/agenda?dia=${hoje}`);
    await expect(p.getByRole("heading", { name: "Mix hoje" })).toBeVisible();
    await expect(faixa.locator('[aria-current="page"]')).toHaveAccessibleName(/^hoje \d+ de /);
    await expect(faixa.locator("ul a")).toHaveCount(7);

    // Dá para marcar até o domingo da semana que vem, e nada depois dele.
    const ultimo = lastOpenDay();
    await faixa.getByRole("link", { name: "Próxima semana" }).click();
    await expect(faixa.locator("ul a")).toHaveCount(7);
    await expect(faixa.getByRole("link", { name: "Próxima semana" })).toHaveCount(0);
    await dia(ultimo).click();
    await expect(faixa.locator('[aria-current="page"]')).toHaveAttribute("href", `/agenda?dia=${ultimo}`);
    await cell(p, 20).click();
    await save(p).click();
    await expect(p.getByText("Você marcou 1 horário: 20h.")).toBeVisible();
    await expect.poll(async () => (await sql`select day::text from availability_votes where player_id = ${id(bala.nick)} and day = ${ultimo}`).length).toBe(1);
    await p.goto(`/agenda?dia=${hoje}`);

    // No domingo, amanhã já é a semana seguinte.
    const outraSemana = !weekOf(hoje).includes(amanha);
    if (outraSemana) await p.goto(`/agenda?dia=${amanha}`);
    else {
      await dia(amanha).focus();
      await p.keyboard.press("Enter");
    }
    await expect(p.getByRole("heading", { name: "Mix amanhã" })).toBeVisible();
    await expect(faixa.locator('[aria-current="page"]')).toHaveAccessibleName(/Horário mais cheio com 10 de 10\. Você marcou 2 horários\./);
    if (outraSemana) await p.goto(`/agenda?dia=${hoje}`);

    // Uma marcação minha aparece na faixa sem recarregar a página.
    else {
      await rowOf(p, 21).click();
      await p.getByRole("button", { name: "Desmarcar 21h" }).click();
      await expect(faixa.locator('[aria-current="page"]')).toHaveAccessibleName(/Você marcou 1 horário\./);
      await dia(hoje).click();
    }
    await expect(p.getByRole("heading", { name: "Mix hoje" })).toBeVisible();

    // Semana anterior: mesmo dia da semana, só consulta, e "Hoje" traz de volta.
    await faixa.getByRole("link", { name: "Semana anterior" }).click();
    await expect(faixa.locator('[aria-current="page"]')).toHaveAccessibleName(/Horário mais cheio com 6 de 10\.$/);
    await expect(p.getByText("Só consulta: os horários já fecharam.")).toBeVisible();
    for (const width of [320, 375, 768, 1280]) {
      await p.setViewportSize({ width, height: 800 });
      expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), `sobra em ${width}`).toBeLessThanOrEqual(0);
    }
    await faixa.getByRole("link", { name: "Hoje", exact: true }).click();
    await expect(p.getByRole("heading", { name: "Mix hoje" })).toBeVisible();

    // O histórico tem fim: não dá para voltar além dele.
    await p.goto(`/agenda?dia=${addDays(hoje, -30)}`);
    await expect(faixa.locator('[aria-current="page"]')).toBeVisible();
    await expect(faixa.getByRole("link", { name: "Semana anterior" })).toHaveCount(0);
    await p.goto(`/agenda?dia=${ontem}`);
    await expect(p.getByRole("heading", { name: "Mix ontem" })).toBeVisible();
    await p.context().close();
  } finally {
    await sql`delete from availability_votes`;
    await sql.end();
  }
});
