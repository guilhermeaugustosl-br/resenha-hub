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
