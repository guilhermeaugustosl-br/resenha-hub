export type Role = "admin" | "organizer" | "member";

const rank: Record<Role, number> = { member: 0, organizer: 1, admin: 2 };

/** true se `role` tem pelo menos o nível de `min` (admin > organizer > member). */
export function hasRole(role: Role, min: Role): boolean {
  return rank[role] >= rank[min];
}

export const roleLabel: Record<Role, string> = {
  admin: "Admin",
  organizer: "Organizador",
  member: "Jogador",
};

/**
 * Quem gerencia um lobby (times, veto, placar, servidor, check-in, expulsar,
 * cancelar): o organizador que criou e qualquer admin. Decisão do Gui (11/12).
 */
export function canManageLobby(
  player: { id: string; role: Role },
  lobby: { createdBy: string | null },
): boolean {
  if (hasRole(player.role, "admin")) return true;
  return hasRole(player.role, "organizer") && lobby.createdBy === player.id;
}
