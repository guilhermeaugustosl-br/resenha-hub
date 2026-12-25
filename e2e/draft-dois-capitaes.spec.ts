import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { createLobby, fillLobby, flights, login, players, recordFlights } from "./support/flow";

// Dois capitães de teste, cada um no seu navegador, com o Realtime de verdade do
// Supabase rodando local (e2e/support/realtime.sh). Depois que o draft começa
// ninguém recarrega nem troca de página: o que aparece chegou sozinho.
test.describe.configure({ mode: "serial" });
test.skip(!process.env.E2E_REALTIME_URL, "precisa do Realtime local: e2e/support/realtime.sh");

const [orgP, capA, capB, ...others] = players.slice(0, 10);
const pages = new Map<string, Page>();
const at = (nick: string) => pages.get(nick)!;
let org: Page, a: Page, b: Page, watcher: Page;
let lobby = "";
const lobbyId = () => lobby.split("/").pop()!;
let sql: postgres.Sql;

const myTurn = (p: Page) => p.getByRole("heading", { name: "Sua vez de escolher" });
const cards = (p: Page) => p.getByRole("button", { name: /^Selecionar / });
/** Um toque seleciona; a carta que ficou marcada de uma vez anterior continua marcada. */
async function select(p: Page, which: "first" | "last") {
  const card = cards(p)[which]();
  if ((await card.getAttribute("aria-pressed")) !== "true") await card.click();
}
const pickButton = (p: Page) => p.getByRole("button", { name: "Escolher", exact: true });
const counter = (p: Page, n: number) => p.getByText(`${n}/8 escolhidos`);

type Action = { url: string; headers: Record<string, string>; body: string };
/** Guarda a última escolha que o navegador mandou, para repetir a mesma requisição fora da vez. */
function recordPicks(page: Page) {
  const box: { last?: Action } = {};
  page.on("request", (r) => {
    const body = r.postData();
    if (r.method() === "POST" && r.headers()["next-action"] && body?.includes("playerId"))
      box.last = { url: r.url(), headers: r.headers(), body };
  });
  return box;
}
const sent = new Map<string, { last?: Action }>();
/** Mesma requisição, sessão e cookies do capitão, com outro jogador e na escolha `pickNo` (padrão: a de agora). */
async function resend(nick: string, playerId: string, pickNo?: number) {
  const { url, headers, body } = sent.get(nick)!.last!;
  const [m] = await sql<{ id: string }[]>`select id from matches where lobby_id = ${lobbyId()}`;
  const data = Object.entries({ playerId, matchId: m.id, pickNo: pickNo ?? (await picksInDb()).length + 1 }).reduce(
    (d, [name, value]) => d.replace(new RegExp(`(name="[^"]*${name}"\r\n\r\n)[0-9a-f-]+`), `$1${value}`),
    body,
  );
  expect(data).toContain(playerId);
  const res = await at(nick).context().request.fetch(url, {
    method: "POST",
    headers: Object.fromEntries(Object.entries(headers).filter(([k]) => !/^(cookie|content-length|host|:)/.test(k))),
    data: Buffer.from(data),
  });
  expect(res.status()).toBe(200);
  return (await res.text()).match(/Não é a sua vez\.|Esse jogador já foi escolhido\.|O draft já terminou\.|Esta escolha chegou atrasada/)?.[0] ?? "aceita";
}

type Pick = { pick_no: number; team: "A" | "B"; nickname: string; player_id: string; picked_by: string };
const picksInDb = () => sql<Pick[]>`
  select p.pick_no, p.team, pl.nickname, p.player_id, by.nickname as picked_by
  from match_draft_picks p join matches m on m.id = p.match_id
  join players pl on pl.id = p.player_id join players by on by.id = p.picked_by
  where m.lobby_id = ${lobbyId()} order by p.pick_no`;
const freeInDb = async () =>
  (
    await sql<{ id: string }[]>`
      select lp.player_id as id from lobby_players lp where lp.lobby_id = ${lobbyId()}
      and not exists (select 1 from match_players mp join matches m on m.id = mp.match_id
                      where m.lobby_id = lp.lobby_id and mp.player_id = lp.player_id)`
  ).map((r) => r.id);

/** O banco não tem escolha repetida, fora da ordem nem feita pelo capitão errado. */
async function checkDb(n: number) {
  const picks = await picksInDb();
  expect(picks.map((p) => p.pick_no)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
  expect(new Set(picks.map((p) => p.player_id)).size).toBe(n);
  picks.forEach((p, i) => {
    expect(p.picked_by).toBe(p.team === "A" ? capA.nick : capB.nick);
    if (i) expect(p.team).not.toBe(picks[i - 1].team);
  });
  const teams = await sql<{ team: string; n: number }[]>`
    select mp.team, count(*)::int n from match_players mp join matches m on m.id = mp.match_id
    where m.lobby_id = ${lobbyId()} group by mp.team`;
  expect(teams.reduce((s, t) => s + t.n, 0)).toBe(n + 2);
  return picks;
}

/** O que a pessoa vê: times (na ordem), histórico, quem está livre e a chance de vitória. */
const screen = (p: Page) =>
  p.evaluate(
    ([na, nb]) => {
      const list = (sel: string) => [...document.querySelectorAll(sel)].map((e) => e.textContent!.trim());
      const room = document.querySelector('section[aria-labelledby="draft-room"]')!;
      const chance = (nick: string) =>
        [...room.querySelectorAll("header h3")].find((h) => h.textContent === `Time ${nick}`)!.parentElement!.nextElementSibling!.textContent;
      return {
        [na]: list(`section[aria-label="Time ${na}"] li .font-display.text-lg`),
        [nb]: list(`section[aria-label="Time ${nb}"] li .font-display.text-lg`),
        history: list('section[aria-labelledby="draft-room"] details:not(:has(button)) li'),
        free: list(".group\\/carta .font-display.text-2xl").sort(),
        chance: [chance(na), chance(nb)],
      };
    },
    [capA.nick, capB.nick],
  );

/** As telas chegam sozinhas à escolha n, iguais entre si e iguais ao banco. */
async function sameEverywhere(n: number, all = [a, b, watcher, org]) {
  for (const p of all) await expect(counter(p, n)).toBeVisible();
  const picks = await checkDb(n);
  const seen = await Promise.all(all.map(screen));
  for (const s of seen) expect(s).toEqual(seen[0]);
  expect(seen[0].history).toEqual(picks.map((p) => `${p.pick_no}. Time ${p.picked_by} escolheu ${p.nickname}`));
  for (const c of [capA, capB])
    expect(seen[0][c.nick]).toEqual([c.nick, ...picks.filter((p) => p.picked_by === c.nick).map((p) => p.nickname)]);
}

/** Organizador abre o draft; os capitães já estão na página e a sala aparece para eles. */
async function openDraft() {
  await org.getByLabel("Capitão 1").selectOption({ label: capA.nick });
  await org.getByLabel("Capitão 2").selectOption({ label: capB.nick });
  await org.getByLabel(/Draft dos capitães/).check();
  await org.getByRole("button", { name: "Montar times" }).click();
  for (const p of [a, b, watcher]) await expect(p.getByRole("heading", { name: "Draft Room" })).toBeVisible();
}
async function undoDraft() {
  await org.getByRole("button", { name: "Desfazer times" }).click();
  await org.getByRole("button", { name: "Apagar e desfazer" }).click();
  for (const p of [a, b, watcher]) await expect(p.getByRole("heading", { name: "Draft Room" })).toHaveCount(0);
  await expect(org.getByRole("button", { name: "Montar times" })).toBeVisible();
}
/** Os dois mandam o número no mesmo instante. */
async function parity() {
  await Promise.all([a.getByRole("button", { name: "2", exact: true }).click(), b.getByRole("button", { name: "3", exact: true }).click()]);
  for (const p of [a, b]) await expect(p.getByText(/soma 5 \(ímpar\)/)).toBeVisible();
}
/** Quem está na vez, sem recarregar: um dos dois, nunca os dois. */
async function turn() {
  const has = async () => Number(await myTurn(a).isVisible()) + Number(await myTurn(b).isVisible());
  await expect.poll(has).toBe(1);
  const mine = await myTurn(a).isVisible();
  const [on, off] = mine ? [capA, capB] : [capB, capA];
  await expect(myTurn(at(off.nick))).toHaveCount(0);
  return { on, off, onPage: at(on.nick), offPage: at(off.nick) };
}

test.beforeAll(async ({ browser }) => {
  sql = postgres(process.env.DATABASE_URL!, { max: 2 });
  for (const p of players.slice(0, 10)) pages.set(p.nick, await login(browser, p));
  for (const p of pages.values()) p.setDefaultTimeout(10_000);
  [org, a, b, watcher] = [orgP, capA, capB, others[0]].map((p) => at(p.nick));
  for (const c of [capA, capB]) sent.set(c.nick, recordPicks(at(c.nick)));
  for (const p of [org, a, b, watcher]) await recordFlights(p);
  lobby = await createLobby(org, "bo1");
  await fillLobby([a, b, ...others.map((p) => at(p.nick))], lobby);
  await sql`update lobby_players set checked_in_at = now() where lobby_id = ${lobbyId()}`;
  await org.goto(lobby);
  for (const p of [a, b, watcher]) {
    await p.goto(lobby);
    // Some se a página for recarregada: prova de que tudo chegou pelo tempo real.
    await p.evaluate(() => Object.assign(window, { semRecarregar: true }));
  }
});
test.afterAll(async () => {
  await sql.end();
  for (const p of pages.values()) await p.context().close();
});

test("draft completo: a vez passa sozinha entre os dois capitães", async ({}, info) => {
  await openDraft();
  await parity();
  const waits: number[] = [];
  for (let n = 0; n < 8; n++) {
    const { on, off, onPage, offPage } = await turn();
    await sameEverywhere(n);
    // Sugestões do motor: só o capitão da vez vê, e com um jogador só não há o que sugerir.
    for (const p of [a, b, watcher, org]) await expect(p.getByText("Sugestões do motor")).toHaveCount(p === onPage && n < 7 ? 1 : 0);
    // Quem espera não tem o que apertar.
    await expect(cards(offPage)).toHaveCount(0);
    await expect(pickButton(offPage)).toHaveCount(0);
    // E, se mandar mesmo assim a requisição da escolha, o servidor recusa.
    if (sent.get(off.nick)!.last) {
      expect(await resend(off.nick, (await freeInDb())[0])).toBe("Não é a sua vez.");
      await checkDb(n);
    }
    await cards(onPage).nth(n < 7 ? n % 2 : 0).click();
    await pickButton(onPage).click();
    await expect(counter(onPage, n + 1)).toBeVisible();
    const start = Date.now();
    await expect(n < 7 ? myTurn(offPage) : offPage.getByRole("heading", { name: "Times fechados" })).toBeVisible();
    waits.push(Date.now() - start);
    if (n < 7) await expect(myTurn(onPage)).toHaveCount(0);
    expect((await picksInDb()).at(-1)!.picked_by).toBe(on.nick);
  }
  await sameEverywhere(8);
  for (const p of [a, b, watcher]) {
    await expect(p.getByRole("heading", { name: "Times fechados" })).toBeVisible();
    expect(await p.evaluate(() => "semRecarregar" in window)).toBe(true);
  }
  // Quem escolheu e quem assiste viram as mesmas fotos voando, uma vez por escolha.
  const order = (await picksInDb()).map((p) => p.player_id);
  for (const p of [org, a, b, watcher]) expect(await flights(p)).toEqual(order);
  // Com o draft fechado, nada mais entra.
  for (const c of [capA, capB]) expect(await resend(c.nick, sent.get(c.nick)!.last!.body.match(/playerId"\r\n\r\n([0-9a-f-]{36})/)![1])).toBe("O draft já terminou.");
  await checkDb(8);
  info.annotations.push({ type: "espera do outro capitão (ms)", description: waits.join(", ") });
  console.log("vez chegou ao outro capitão em (ms):", waits.join(", "));
});

/** Segunda aba do capitão, como quem deixou o site aberto no celular e no computador. */
async function newTab(nick: string, before?: (p: Page) => Promise<void>) {
  const t = await at(nick).context().newPage();
  t.setDefaultTimeout(10_000);
  await before?.(t);
  await t.goto(lobby);
  return t;
}
async function redraft() {
  if (await org.getByRole("button", { name: "Desfazer times" }).isVisible()) await undoDraft();
  await openDraft();
  await parity();
}

test("escolhas ao mesmo tempo: só uma vale por vez", async () => {
  await redraft();
  const twin = new Map([[capA.nick, await newTab(capA.nick)], [capB.nick, await newTab(capB.nick)]]);
  const all = [a, b, watcher, org, ...twin.values()];
  const answers: Record<string, number> = {};
  const count = (replies: string[]) => replies.forEach((r) => (answers[r] = (answers[r] ?? 0) + 1));
  for (let n = 0; n < 8; n++) {
    const { on, off, onPage } = await turn();
    const second = twin.get(on.nick)!;
    await expect(myTurn(second)).toBeVisible();
    await select(onPage, "first");
    const wanted = await onPage.locator('input[name="playerId"]').inputValue();
    if (n % 4 < 2) {
      // O mesmo capitão em duas abas, com jogadores diferentes, mais 3 requisições.
      await select(second, "last");
      const free = await freeInDb();
      // Botões achados antes: o clique sai mesmo que a outra aba ganhe por milésimos.
      const buttons = await Promise.all([onPage, second].map((p) => pickButton(p).elementHandle()));
      const [, , ...replies] = await Promise.all([
        ...buttons.map((el) => el!.evaluate((e) => (e as HTMLButtonElement).click()).then(() => "")),
        ...free.slice(0, 3).map((id) => resend(on.nick, id)),
      ]);
      count(replies);
    } else {
      // Os dois capitães querem o mesmo jogador no mesmo instante.
      const [, ...replies] = await Promise.all([
        pickButton(onPage).click(),
        ...Array.from({ length: 4 }, () => resend(off.nick, wanted)),
      ]);
      expect(replies).not.toContain("aceita");
      count(replies);
    }
    // As telas mostram a escolha: a gravação terminou e o banco pode ser conferido.
    await sameEverywhere(n + 1, all);
    const pick = (await picksInDb())[n];
    expect(pick.picked_by).toBe(on.nick);
    if (n % 4 >= 2) expect(pick.player_id).toBe(wanted);
  }
  console.log("respostas às requisições simultâneas:", JSON.stringify(answers));
  for (const t of twin.values()) await t.close();
});

test("escolha atrasada: o pedido de uma vez que passou não vale na vez seguinte", async () => {
  await redraft();
  const { on, onPage, offPage } = await turn();
  // Na segunda aba, o toque em Escolher sai mas fica preso no caminho (internet ruim).
  const slow = await newTab(on.nick);
  await expect(myTurn(slow)).toBeVisible();
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  let stuck = false;
  await slow.route("**/lobbies/*", async (route) => {
    if (route.request().method() === "POST" && route.request().postData()?.includes("playerId")) {
      stuck = true;
      await held;
    }
    await route.continue();
  });
  await select(slow, "last");
  const late = await slow.locator('input[name="playerId"]').inputValue();
  await pickButton(slow).click();
  await expect.poll(() => stuck).toBe(true);
  // Enquanto isso a vez dele e a do outro capitão passam, e volta a ser a vez dele.
  for (const p of [onPage, offPage]) {
    await expect(myTurn(p)).toBeVisible();
    await select(p, "first");
    await pickButton(p).click();
  }
  await expect(myTurn(onPage)).toBeVisible();
  const answer = slow.waitForResponse((r) => r.request().method() === "POST" && !!r.request().postData()?.includes("playerId"));
  release();
  await (await answer).finished();
  await checkDb(2);
  expect(await freeInDb()).toContain(late);
  await expect(slow.getByText("Esta escolha chegou atrasada")).toBeVisible();
  // A vez continua com ele, e a escolha feita agora vale.
  await sameEverywhere(2, [a, b, watcher, org, slow]);
  await select(onPage, "first");
  await pickButton(onPage).click();
  await sameEverywhere(3);
  await slow.close();
});

test("rajada: os dois capitães pedem todos os jogadores de uma vez", async () => {
  await redraft();
  const free = await freeInDb();
  const replies = await Promise.all(free.flatMap((id) => [resend(capA.nick, id), resend(capB.nick, id)]));
  const picks = await picksInDb();
  // Cada resposta "aceita" é uma escolha gravada; a ordem e os times são conferidos no banco.
  expect(replies.filter((r) => r === "aceita")).toHaveLength(picks.length);
  expect(picks.length).toBeGreaterThan(0);
  await sameEverywhere(picks.length);
  console.log(`rajada: ${replies.length} requisições, ${picks.length} escolhas válidas`);
});

test("conexão que cai no meio: o capitão recebe a vez ao voltar", async () => {
  await redraft();
  const { off, onPage, offPage } = await turn();
  // Outra aba de quem espera, com o WebSocket sob controle do teste.
  let drop = async () => {};
  let blocked = false;
  const flaky = await newTab(off.nick, (p) =>
    p.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
      if (blocked) return void ws.close();
      ws.connectToServer();
      drop = () => ws.close();
    }),
  );
  await expect(counter(flaky, 0)).toBeVisible();
  await flaky.waitForTimeout(3000); // assinatura do tempo real no ar
  blocked = true;
  await drop();
  await cards(onPage).first().click();
  await pickButton(onPage).click();
  await expect(myTurn(offPage)).toBeVisible();
  await expect(counter(flaky, 0)).toBeVisible();
  blocked = false;
  const start = Date.now();
  await expect(myTurn(flaky)).toBeVisible({ timeout: 40_000 });
  console.log("depois da queda, a vez chegou em (ms):", Date.now() - start);
  await flaky.close();
});

test("quem abre a página no instante da escolha não fica para trás", async () => {
  await redraft();
  for (let n = 0; n < 6; n++) {
    const { off, onPage } = await turn();
    await cards(onPage).first().click();
    const late = await newTab(off.nick);
    await pickButton(onPage).click();
    await expect(counter(late, n + 1)).toBeVisible({ timeout: 8000 });
    await late.close();
  }
});
