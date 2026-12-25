import { hasRole, type Role } from "./permissions";

/** Telas do Gerenciamento interno e o papel mínimo de cada uma. */
const TABS: { href: string; label: string; min: Role }[] = [
  { href: "/admin/usuarios", label: "Usuários", min: "admin" },
  { href: "/admin/pedidos", label: "Pedidos de acesso", min: "admin" },
  { href: "/admin/convites", label: "Convites", min: "admin" },
  { href: "/admin/comprometimento", label: "Comprometimento", min: "organizer" },
  { href: "/admin/comunidade", label: "Links da comunidade", min: "admin" },
  { href: "/admin/servidores", label: "Servidores", min: "admin" },
  { href: "/admin/auditoria", label: "Auditoria", min: "admin" },
];

export function adminTabsFor(role: Role) {
  return TABS.filter((t) => hasRole(role, t.min)).map(({ href, label }) => ({ href, label }));
}
