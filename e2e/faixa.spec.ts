import { devices, expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { E2E_PASSWORD } from "./support/db.mjs";
import { abrirCheckin, apagarLobby, faixaDe, lobbyCom } from "./support/faixa";
import { login, players } from "./support/flow";

// Faixa do mix ao vivo (docs/ux.md). Aqui não há Realtime: "voltar a internet" faz a faixa buscar.
// O aviso que chega sozinho está em faixa-tempo-real.spec.ts.
const [org, bala] = players;
const buscar = (p: Page) => p.evaluate(() => dispatchEvent(new Event("online")));

test("faixa: segue as duas contas do check-in ao resultado, sem abrir o lobby", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  let id = "";
  try {
    const [a, b] = [await login(browser, org), await login(browser, bala)];
    // Sobra de outro teste não entra na conta.
    await sql`update lobbies set status = 'cancelled' where status not in ('finished', 'cancelled')`;
    id = await lobbyCom(sql, 7);
    await Promise.all([a.goto("/ranking"), b.goto("/comunidade")]);
    for (const p of [a, b]) await expect(faixaDe(p)).toContainText("7 de 10 jogadores");

    await abrirCheckin(sql, id);
    await buscar(a);
    await expect(faixaDe(a)).toContainText(/Confirme em\s*[34]:\d\d/);
    await faixaDe(a).getByRole("button", { name: "Confirmar" }).click();
    await expect(faixaDe(a)).toContainText("Presença confirmada");
    await expect(a).toHaveURL(/\/ranking$/);
    const [{ n }] = await sql`select count(*)::int n from lobby_players where lobby_id = ${id} and checked_in_at is not null`;
    expect(n).toBe(1);
    await buscar(b);
    await expect(faixaDe(b)).toContainText("1 de 10 prontos");

    // Fechada, só volta quando a etapa muda.
    await faixaDe(a).getByRole("button", { name: "Esconder a faixa do mix" }).click();
    await expect(faixaDe(a)).toBeHidden();
    await a.reload();
    await a.waitForResponse((r) => r.url().endsWith("/api/faixa"));
    await expect(faixaDe(a)).toBeHidden();

    // Vez do capitão A no veto: só ele é chamado.
    const [m] = await sql`insert into matches (lobby_id, format, captain_a, captain_b, veto_starts, veto_turn_started_at)
      select ${id}, 'bo1', (select id from players where nickname = ${org.nick}), (select id from players where nickname = ${bala.nick}), 'A', now() returning id`;
    await sql`insert into match_players (match_id, player_id, team, mu_before, sigma_before)
      select ${m.id}, player_id, (case when player_id = (select id from players where nickname = ${bala.nick}) then 'B' else 'A' end)::team_side, 25, 8
      from lobby_players where lobby_id = ${id}`;
    await sql`update lobbies set status = 'veto' where id = ${id}`;
    for (const p of [a, b]) await buscar(p);
    await expect(faixaDe(a)).toContainText("Sua vez");
    await expect(faixaDe(b)).toContainText(`Vez de ${org.nick}`);

    await sql`update matches set released_at = now(), live_score_a = 8, live_score_b = 5 where id = ${m.id}`;
    await sql`update lobbies set status = 'live' where id = ${id}`;
    for (const p of [a, b]) await buscar(p);
    await expect(faixaDe(a)).toContainText("8 a 5");
    await expect(faixaDe(b)).toContainText("5 a 8");

    await sql`insert into match_maps (match_id, "order", map_id, score_a, score_b) select ${m.id}, 1, id, 13, 9 from maps limit 1`;
    await sql`update matches set winner = 'A', finished_at = now() where id = ${m.id}`;
    await sql`update lobbies set status = 'finished' where id = ${id}`;
    for (const p of [a, b]) await buscar(p);
    await expect(faixaDe(a)).toContainText("Vitória 13 a 9");
    await expect(faixaDe(b)).toContainText("Derrota 9 a 13");
    // Leva à partida, some lá e não repete o que a pessoa acabou de ver.
    await faixaDe(a).getByRole("link").click();
    await a.waitForURL(`**/partidas/${m.id}`);
    await expect(faixaDe(a)).toBeHidden();
    const resposta = a.waitForResponse((r) => r.url().endsWith("/api/faixa"));
    await a.getByRole("navigation", { name: "Menu principal" }).getByRole("link", { name: "Ranking" }).click();
    await resposta;
    await a.waitForTimeout(500);
    await expect(faixaDe(a)).toBeHidden();
  } finally {
    if (id) await apagarLobby(sql, id);
    await sql.end();
  }
});

test("faixa no celular: não cobre o menu, dá a vez à barra da Agenda e deixa o fim da página livre", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  let id = "";
  try {
    await sql`update lobbies set status = 'cancelled' where status not in ('finished', 'cancelled')`;
    id = await lobbyCom(sql, 7);
    await abrirCheckin(sql, id);
    const p = await (await browser.newContext({ locale: "pt-BR", ...devices["iPhone SE"] })).newPage();
    await p.goto("/login");
    await p.getByLabel("E-mail", { exact: true }).fill(org.email);
    await p.getByLabel("Senha", { exact: true }).fill(E2E_PASSWORD);
    await p.getByRole("button", { name: "Entrar" }).click();
    await expect(faixaDe(p)).toBeVisible();
    await p.goto("/ranking");
    await expect(faixaDe(p)).toBeVisible();
    await expect.poll(() => p.evaluate(() => document.querySelector("[data-faixa]")!.getAnimations().length)).toBe(0);

    const caixa = (await faixaDe(p).boundingBox())!;
    const menu = (await p.locator("nav:visible").last().boundingBox())!;
    expect(caixa.y + caixa.height).toBeLessThanOrEqual(menu.y);
    expect(caixa.x).toBeGreaterThanOrEqual(0);
    for (const botao of await faixaDe(p).getByRole("button").all()) {
      const b = (await botao.boundingBox())!;
      expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
    }
    // O título inteiro cabe em 320 px, sem a contagem quebrar no meio.
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await p.evaluate(() => scrollTo({ top: 1e6, behavior: "instant" }));
    const politica = (await p.getByRole("link", { name: "Política de privacidade" }).boundingBox())!;
    expect(politica.y + politica.height).toBeLessThanOrEqual(caixa.y);

    await p.goto("/agenda");
    await expect(faixaDe(p)).toBeVisible();
    await p.getByRole("group", { name: "Escolher horários" }).getByRole("button", { disabled: false }).last().click();
    await expect(p.getByRole("region", { name: "Mudanças não salvas" })).toBeVisible();
    await expect(faixaDe(p)).toBeHidden();
    await p.getByRole("button", { name: "Descartar" }).click();
    await expect(faixaDe(p)).toBeVisible();
  } finally {
    if (id) await apagarLobby(sql, id);
    await sql.end();
  }
});
