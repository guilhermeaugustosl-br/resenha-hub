import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { abrirCheckin, apagarLobby, faixaDe, lobbyCom } from "./support/faixa";
import { login, players } from "./support/flow";

// Faixa do mix com o Realtime de verdade (e2e/support/realtime.sh): ninguém recarrega nem navega.
test.skip(!process.env.E2E_REALTIME_URL, "precisa do Realtime local: e2e/support/realtime.sh");

test("faixa ao vivo: aparece e muda sozinha, e a confirmação de um chega para o outro", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  let id = "";
  try {
    await sql`update lobbies set status = 'cancelled' where status not in ('finished', 'cancelled')`;
    const [a, b] = [await login(browser, players[0]), await login(browser, players[1])];
    // Espera a assinatura entrar no ar: ela mesma faz uma busca.
    const pronta = Promise.all([a, b].map((p) => p.waitForResponse((r) => r.url().endsWith("/api/faixa")).then(() => p.waitForResponse((r) => r.url().endsWith("/api/faixa"), { timeout: 30_000 }))));
    await Promise.all([a.goto("/ranking"), b.goto("/comunidade")]);
    await pronta;

    id = await lobbyCom(sql, 7);
    for (const p of [a, b]) await expect(faixaDe(p)).toContainText("7 de 10 jogadores", { timeout: 15_000 });
    await a.waitForTimeout(3000); // a assinatura do lobby entra depois de ele aparecer
    await abrirCheckin(sql, id);
    for (const p of [a, b]) await expect(faixaDe(p)).toContainText("0 de 10 prontos", { timeout: 15_000 });
    await faixaDe(a).getByRole("button", { name: "Confirmar" }).click();
    await expect(faixaDe(b)).toContainText("1 de 10 prontos", { timeout: 15_000 });
    await sql`update lobbies set status = 'cancelled' where id = ${id}`;
    for (const p of [a, b]) await expect(faixaDe(p)).toBeHidden({ timeout: 15_000 });
  } finally {
    if (id) await apagarLobby(sql, id);
    await sql.end();
  }
});
