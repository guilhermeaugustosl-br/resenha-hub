import { expect, test, type Page } from "@playwright/test";
import { TOURS } from "../src/lib/tours";
import postgres from "postgres";
import { login, players } from "./support/flow";

// Com um TeamSpeak cadastrado (ninguém conecta nele aqui), o tour dele aparece.
const withSql = async (run: (sql: postgres.Sql) => Promise<unknown>) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await run(sql);
  await sql.end();
};
test.beforeAll(() =>
  withSql(
    (sql) => sql`insert into teamspeak_server (host, voice_port, query_port, sid, login, password_enc)
      values ('ts.exemplo.net', 9987, 10011, 1, 'teste', 'x') on conflict do nothing`,
  ),
);
test.afterAll(() => withSql((sql) => sql`delete from teamspeak_server`));

const card = (p: Page) => p.getByTestId("tour").getByRole("dialog");

async function open(p: Page, title: string) {
  await p.getByRole("button", { name: "Ajuda e tour guiado" }).click();
  await p.getByRole("dialog", { name: "Ajuda e tour guiado" }).getByRole("button", { name: title }).click();
}

// Passa por todos os tours nos dois tamanhos de tela. Se uma tela mudar e o
// alvo de um passo sumir, falha aqui dizendo qual.
for (const [nome, viewport] of [
  ["computador", { width: 1280, height: 800 }],
  ["celular", { width: 390, height: 800 }],
] as const) {
  test(`todos os tours acham os seus alvos (${nome})`, async ({ browser }) => {
    const p = await login(browser, players[0]);
    await p.setViewportSize(viewport);
    for (const tour of TOURS) {
      await open(p, tour.title);
      // Segue o que aparece na tela: passo opcional depende do que há no banco.
      const vistos: string[] = [];
      let contagem = "";
      for (;;) {
        const passo = `${tour.title}: depois de "${vistos.at(-1) ?? "abrir"}"`;
        const tela = p.locator('[data-testid="tour"]:not([data-phase="busca"])');
        await expect(tela, passo).toBeAttached();
        const titulo = (await card(p).getByRole("heading").textContent())!;
        const step = tour.steps.find((s) => s.title === titulo)!;
        await expect(tela, `${tour.title}: ${titulo}`).toHaveAttribute("data-phase", step.target ? "alvo" : "centro");
        const box = (await card(p).boundingBox())!;
        expect(
          box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height,
          `${tour.title}: ${titulo} cabe na tela`,
        ).toBe(true);
        vistos.push(titulo);
        contagem = (await card(p).getByText(/^\d+ \/ \d+$/).textContent())!;
        await card(p).getByRole("button", { name: /Próximo|Concluir/ }).click();
        if (step === tour.steps.at(-1)) break;
        await expect(card(p).getByRole("heading", { name: titulo, exact: true })).toHaveCount(0);
      }
      const esperados = tour.steps.filter((s) => !s.optional || vistos.includes(s.title)).map((s) => s.title);
      expect(vistos, tour.title).toEqual(esperados);
      // O contador termina no número de passos que a pessoa viu, sem pular.
      expect(contagem, tour.title).toBe(`${vistos.length} / ${vistos.length}`);
      await expect(p.getByTestId("tour")).toHaveCount(0);
    }
  });
}

// Quem já ligou o TS não tem na tela os passos de ligar: o tour pula os quatro
// na hora, sem deixar a tela escura e sem balão.
test("tour do TeamSpeak com o TS já ligado não trava", async ({ browser }) => {
  await withSql(
    (sql) => sql`insert into teamspeak_links (player_id, uid, nickname, linked_at)
      select id, 'e2e-tour', nickname, now() from players where nickname = ${players[0].nick}`,
  );
  try {
    const p = await login(browser, players[0]);
    await open(p, "Ligar meu TeamSpeak");
    const titulo = card(p).getByRole("heading");
    await expect(titulo).toHaveText("Para que serve");
    // Só conta os passos que aparecem para quem já ligou.
    await expect(card(p).getByText("1 / 2", { exact: true })).toBeVisible();
    // Com a espera antiga eram 6 s; o limite tem folga para máquina lenta.
    await card(p).getByRole("button", { name: "Próximo" }).click();
    await expect(titulo).toHaveText("É só isso", { timeout: 1_400 });
    await expect(card(p).getByText("2 / 2", { exact: true })).toBeVisible();
    await card(p).getByRole("button", { name: "Anterior" }).click();
    await expect(titulo).toHaveText("Para que serve", { timeout: 1_400 });
  } finally {
    await withSql((sql) => sql`delete from teamspeak_links where uid = 'e2e-tour'`);
  }
});

test("treino do mix: tocar no destaque avança; continuar depois e pular", async ({ browser }) => {
  const p = await login(browser, players[2]);
  await p.getByRole("button", { name: "Agora não" }).first().click();
  await open(p, "Jogar um mix");
  await card(p).getByRole("button", { name: "Próximo" }).click();
  await card(p).getByRole("button", { name: "Próximo" }).click();
  await p.getByRole("button", { name: "Entrar no lobby" }).click();
  await expect(card(p).getByRole("heading")).toHaveText("Você está dentro");

  // Continuar depois guarda o passo, mesmo recarregando a página.
  await card(p).getByRole("button", { name: "Continuar depois" }).click();
  await p.goto("/ranking");
  await open(p, "Jogar um mix");
  await expect(card(p).getByRole("heading")).toHaveText("Você está dentro");
  await card(p).getByRole("button", { name: "Anterior" }).click();
  await expect(p.getByRole("button", { name: "Entrar no lobby" })).toBeVisible();

  // Pular esquece o passo.
  await card(p).getByRole("button", { name: "Pular tour" }).click();
  await open(p, "Jogar um mix");
  await expect(card(p).getByRole("heading")).toHaveText("Um mix de mentira");

  // Voltar do navegador no meio pausa, em vez de prender a pessoa.
  await p.goBack();
  await expect(p.getByTestId("tour")).toHaveCount(0);
  // Jogador comum não vê o tour do organizador.
  await p.getByRole("button", { name: "Ajuda e tour guiado" }).click();
  await expect(p.getByRole("button", { name: /Organizar um mix/ })).toHaveCount(0);
});
