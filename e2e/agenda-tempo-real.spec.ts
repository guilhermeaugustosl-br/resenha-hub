import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { login, players } from "./support/flow";

// Agenda aberta por duas pessoas com o Realtime de verdade (e2e/support/realtime.sh):
// o que uma marca aparece para a outra sem recarregar.
test.skip(!process.env.E2E_REALTIME_URL, "precisa do Realtime local: e2e/support/realtime.sh");

test("agenda ao vivo: voto, lote e lobby chegam sozinhos para quem está olhando", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const [org, bala] = players;
  try {
    const [{ day }] = await sql`select ((now() at time zone 'America/Sao_Paulo')::date + 1)::text as day`;
    await sql`delete from availability_votes`;
    const o = await login(browser, org);
    const p = await login(browser, bala);
    // Conta as recargas de dados de quem só olha.
    let reloads = 0;
    o.on("request", (r) => r.headers()["rsc"] && r.url().includes("/agenda") && !r.headers()["next-router-prefetch"] && reloads++);
    for (const page of [o, p]) await page.goto(`/agenda?dia=${day}`);
    const row = (hour: number) => o.locator(`[id="${hour}h"]`);
    await expect(row(20).getByText("Ninguém marcou")).toBeVisible();
    // Espera a assinatura entrar no ar (ela mesma recarrega uma vez).
    await expect.poll(() => reloads, { timeout: 30_000 }).toBeGreaterThan(0);
    await o.waitForTimeout(2000);

    const grade = p.getByRole("group", { name: "Escolher horários" });
    const save = () => p.getByRole("region", { name: "Mudanças não salvas" }).getByRole("button", { name: "Salvar" }).click();
    await grade.getByRole("button", { name: /^20h/ }).click();
    await save();
    await expect(row(20).getByText("Faltam 9 pessoas")).toBeVisible();

    reloads = 0;
    await p.getByRole("button", { name: "Todos", exact: true }).click();
    await save();
    await expect(row(23).getByText("Faltam 9 pessoas")).toBeVisible();
    await o.waitForTimeout(3000);
    // Oito votos de uma vez não viram oito recargas.
    expect(reloads).toBeLessThanOrEqual(3);

    await p.getByRole("button", { name: "Limpar" }).click();
    await save();
    await expect(row(20).getByText("Ninguém marcou")).toBeVisible();

    // Lobby aberto por outra pessoa também aparece.
    await sql`insert into lobbies (created_by, scheduled_at)
      select id, (${day}::date + time '20:00') at time zone 'America/Sao_Paulo' from players where nickname = ${org.nick}`;
    await expect(p.getByRole("button", { name: /^20h Lobby aberto/ })).toBeVisible();
  } finally {
    await sql`update lobbies set status = 'cancelled' where scheduled_at is not null and status = 'open'`;
    await sql`delete from availability_votes`;
    await sql.end();
  }
});
