import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { getCurrentPlayer } from "@/lib/auth";
import { hasRole } from "@/lib/permissions";
import { Logo } from "@/components/logo";
import { MobileNav, type NavItem } from "@/components/mobile-nav";
import { NavGroup, NavLink } from "@/components/nav-link";
import { OnlineBadge } from "@/components/online";
import { NotificationBell } from "@/components/notification-bell";
import { getDb } from "@/db";
import type { AnyDb } from "@/lib/lobby-db";
import { unreadCount } from "@/lib/notifications-db";

/** Menu principal: no computador fica no topo; no celular, os 4 primeiros vão para a barra de baixo. */
const MAIN: NavItem[] = [
  { href: "/lobbies", label: "Lobbies" },
  { href: "/agenda", label: "Agenda" },
  { href: "/ranking", label: "Ranking" },
  { href: "/partidas", label: "Partidas" },
  { href: "/temporadas", label: "Temporadas" },
  { href: "/conquistas", label: "Conquistas" },
  { href: "/mapas", label: "Mapas" },
  { href: "/montar-times", label: "Montar times" },
  { href: "/comunidade", label: "Comunidade" },
  { href: "/ajuda", label: "Ajuda" },
];

export async function Header() {
  const me = await getCurrentPlayer().catch(() => null);
  const unread = me ? await unreadCount(getDb() as AnyDb, me.id).catch(() => 0) : 0;
  const admin: NavItem[] = [];
  if (me && hasRole(me.role, "organizer")) admin.push({ href: "/admin/comprometimento", label: "Comprometimento" });
  if (me && hasRole(me.role, "admin"))
    admin.push(
      { href: "/admin/jogadores", label: "Jogadores" },
      { href: "/admin/convites", label: "Convites" },
      { href: "/admin/servidores", label: "Servidores" },
      { href: "/admin/comunidade", label: "Links da comunidade" },
      { href: "/admin/auditoria", label: "Auditoria" },
    );

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5 md:pb-1">
          <Link href="/" className="mr-auto" aria-label="RESENHA HUB, página inicial">
            <Logo />
          </Link>
          {me ? (
            <>
              <span className="hidden text-sm sm:inline">
                <OnlineBadge meId={me.id} />
              </span>
              <NotificationBell meId={me.id} initialUnread={unread} />
              <Link
                href="/perfil"
                aria-label={`Meu perfil (${me.nickname})`}
                className="flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900 py-1 pr-1 pl-1 text-sm font-medium text-zinc-200 hover:border-amber-500/60 sm:pr-3"
              >
                <span
                  aria-hidden
                  className="flex size-7 items-center justify-center rounded-full bg-amber-500 font-display text-sm font-bold text-zinc-950"
                >
                  {me.nickname.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-[9rem] truncate sm:inline">{me.nickname}</span>
              </Link>
              <form action={logout} className="hidden md:block">
                <button className="text-sm text-zinc-500 hover:text-zinc-100">Sair</button>
              </form>
            </>
          ) : (
            <>
              <Link href="/ajuda" className="text-sm text-zinc-400 hover:text-zinc-100">
                Ajuda
              </Link>
              <Link
                href="/login"
                className="btn btn-glow rounded-md bg-amber-500 px-3 py-1.5 text-sm text-zinc-950 hover:bg-amber-400"
              >
                Entrar
              </Link>
            </>
          )}
        </div>
        {me && (
          <nav aria-label="Menu principal" className="mx-auto hidden max-w-5xl items-center gap-6 px-4 md:flex">
            {MAIN.map((m) => (
              <NavLink key={m.href} href={m.href}>
                {m.label}
              </NavLink>
            ))}
            {admin.length > 0 && (
              <span className="ml-auto">
                <NavGroup label="Admin" items={admin} />
              </span>
            )}
          </nav>
        )}
      </header>
      {me && (
        <MobileNav
          main={[{ href: "/", label: "Início" }, ...MAIN.slice(0, 3)]}
          more={[...MAIN.slice(3), { href: "/perfil", label: "Meu perfil" }, ...admin]}
        />
      )}
    </>
  );
}
