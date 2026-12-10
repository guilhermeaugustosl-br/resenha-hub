import "server-only";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb, schema } from "@/db";
import { hasRole, type Role } from "./permissions";
import { createSupabaseServerClient } from "./supabase/server";

export type CurrentPlayer = typeof schema.players.$inferSelect;

/**
 * Jogador logado, ou null. getUser() valida o token no servidor do Supabase,
 * então não confiamos só no cookie. Cacheado por requisição.
 */
export const getCurrentPlayer = cache(async (): Promise<CurrentPlayer | null> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const [player] = await getDb()
    .select()
    .from(schema.players)
    .where(eq(schema.players.userId, data.user.id))
    .limit(1);
  if (!player || player.status !== "active") return null;
  return player;
});

/** Para páginas e ações: exige login e, opcionalmente, um papel mínimo. */
export async function requirePlayer(min: Role = "member"): Promise<CurrentPlayer> {
  const player = await getCurrentPlayer();
  if (!player) redirect("/login");
  if (!hasRole(player.role, min)) redirect("/?erro=permissao");
  return player;
}
