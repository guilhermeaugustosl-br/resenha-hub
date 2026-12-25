import { getDb } from "@/db";
import { getCurrentPlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { searchAll } from "@/lib/search-db";
import { allowSearch } from "@/lib/search-limit";

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Busca rápida do cabeçalho (?q=). Só para jogador ativo logado. */
export async function GET(request: Request) {
  const me = await getCurrentPlayer();
  if (!me) return reply({ error: "login" }, 401);
  if (!allowSearch(me.id)) return reply({ error: "limite" }, 429);
  const q = new URL(request.url).searchParams.get("q") ?? "";
  try {
    return reply(await searchAll(getDb() as AnyDb, q, me.id));
  } catch (e) {
    console.error("busca", e);
    return reply({ error: "falha" }, 500);
  }
}
