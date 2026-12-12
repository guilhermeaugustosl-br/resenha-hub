import "server-only";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb, schema } from "@/db";
import { emailConfirmationRequired } from "./email-confirmation";
import { canManageLobby, hasRole, type Role } from "./permissions";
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
  // O Supabase já barra o login sem confirmação; isto é a segunda tranca.
  if (emailConfirmationRequired() && !data.user.email_confirmed_at) return null;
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

/**
 * Para ações de gerência de um lobby: exige organizador e devolve o jogador só
 * se ele pode mexer NESTE lobby (dono ou admin). Caso contrário, null.
 */
export async function requireLobbyManager(
  lobbyId: string,
): Promise<CurrentPlayer | null> {
  const me = await requirePlayer("organizer");
  const [lobby] = await getDb()
    .select({ createdBy: schema.lobbies.createdBy })
    .from(schema.lobbies)
    .where(eq(schema.lobbies.id, lobbyId))
    .limit(1);
  return lobby && canManageLobby(me, lobby) ? me : null;
}
