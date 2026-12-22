import { expect, test, type Page } from "@playwright/test";
import { TOURS } from "../src/lib/tours";
import { login, players } from "./support/flow";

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
      for (const [i, step] of tour.steps.entries()) {
        if (step.optional) continue; // depende do que existe no banco
        const passo = `${tour.title}: ${step.title}`;
        await expect(card(p).getByRole("heading"), passo).toHaveText(step.title);
        // Os opcionais seguintes podem ou não aparecer: passa por eles.
        await expect(p.getByTestId("tour"), passo).toHaveAttribute("data-phase", step.target ? "alvo" : "centro");
        const box = (await card(p).boundingBox())!;
        expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height, passo).toBe(true);
        const proximo = tour.steps.slice(i + 1).find((s) => !s.optional);
        await card(p).getByRole("button", { name: /Próximo|Concluir/ }).click();
        for (const o of tour.steps.slice(i + 1)) {
          if (!o.optional) break;
          const alvo = proximo ? card(p).getByRole("heading", { name: proximo.title, exact: true }) : null;
          const opcional = card(p).getByRole("heading", { name: o.title, exact: true });
          const some = p.getByTestId("tour");
          await expect(alvo ? opcional.or(alvo) : opcional).toBeVisible();
          if (await opcional.isVisible()) {
            await expect(some).toHaveAttribute("data-phase", "alvo");
            await card(p).getByRole("button", { name: /Próximo|Concluir/ }).click();
          }
        }
      }
      await expect(p.getByTestId("tour")).toHaveCount(0);
    }
  });
}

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
