export type Role = "superadmin" | "admin" | "organizer" | "member";

const rank: Record<Role, number> = { member: 0, organizer: 1, admin: 2, superadmin: 3 };

/** true se `role` tem pelo menos o nível de `min` (superadmin > admin > organizer > member). */
export function hasRole(role: Role, min: Role): boolean {
  return rank[role] >= rank[min];
}

export const roleLabel: Record<Role, string> = {
  superadmin: "Superadmin",
  admin: "Admin",
  organizer: "Organizador",
  member: "Jogador",
};

/** Do mais baixo ao mais alto, para listas e filtros. */
export const ROLES: Role[] = ["member", "organizer", "admin", "superadmin"];

/**
 * Papéis que `actor` pode dar (no convite ou ao editar alguém). Pedido do Gui
 * (15/12): admin promove jogador ⇄ organizador; só o superadmin cria ou
 * rebaixa admin. Ninguém cria superadmin pelo site: isso é só no banco.
 */
export function assignableRoles(actor: Role): Role[] {
  if (actor === "superadmin") return ["member", "organizer", "admin"];
  if (actor === "admin") return ["member", "organizer"];
  return [];
}

/**
 * Se `actor` pode editar ou excluir `target`: precisa estar acima dele na
 * hierarquia e não ser ele mesmo. Admin cuida de jogadores e organizadores;
 * superadmin também de admins. Superadmin não é mexido pelo site.
 */
export function canManageUser(
  actor: { id: string; role: Role },
  target: { id: string; role: Role },
): boolean {
  if (actor.id === target.id) return false;
  if (!hasRole(actor.role, "admin")) return false;
  return rank[actor.role] > rank[target.role];
}

/** Se `actor` pode passar `target` para o papel `to`. */
export function canChangeRole(
  actor: { id: string; role: Role },
  target: { id: string; role: Role },
  to: Role,
): boolean {
  return canManageUser(actor, target) && assignableRoles(actor.role).includes(to);
}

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

/**
 * Quem escolhe os dois capitães (ao montar os times e ao trocar capitão):
 * só quem abriu o lobby, mesmo que um admin possa gerenciar o resto.
 * Pedido do Gui (14/12). Lobby sem dono (criador apagado): admin.
 */
export function canPickCaptains(
  player: { id: string; role: Role },
  lobby: { createdBy: string | null },
): boolean {
  if (lobby.createdBy === null) return hasRole(player.role, "admin");
  return lobby.createdBy === player.id && hasRole(player.role, "organizer");
}
