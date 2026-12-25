import { getDb } from "@/db";
import { getCurrentPlayer } from "@/lib/auth";
import { faixaDoMix } from "@/lib/faixa-db";
import type { AnyDb } from "@/lib/lobby-db";

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Faixa do mix ao vivo: o lobby da própria pessoa logada, com a hora do servidor para a contagem. */
export async function GET() {
  const me = await getCurrentPlayer();
  if (!me) return reply({ error: "login" }, 401);
  try {
    return reply({ faixa: await faixaDoMix(getDb() as AnyDb, me.id), agora: Date.now() });
  } catch (e) {
    console.error("faixa", e);
    return reply({ error: "falha" }, 500);
  }
}
