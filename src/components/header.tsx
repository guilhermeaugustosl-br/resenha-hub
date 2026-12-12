import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { getCurrentPlayer } from "@/lib/auth";
import { hasRole } from "@/lib/permissions";
import { Logo } from "@/components/logo";
import { NavLink } from "@/components/nav-link";
import { OnlineBadge } from "@/components/online";
import { NotificationBell } from "@/components/notification-bell";
import { getDb } from "@/db";
import type { AnyDb } from "@/lib/lobby-db";
import { unreadCount } from "@/lib/notifications-db";

export async function Header() {
  const me = await getCurrentPlayer().catch(() => null);
  const unread = me ? await unreadCount(getDb() as AnyDb, me.id).catch(() => 0) : 0;
  return (
    <header className="sticky top-0 z-20 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur">
      <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 pt-3 pb-2">
        <Link href="/" className="mr-auto" aria-label="RESENHA HUB, página inicial">
          <Logo />
        </Link>
        {me ? (
          <>
            <span className="text-sm">
              <OnlineBadge meId={me.id} />
            </span>
            <NotificationBell meId={me.id} initialUnread={unread} />
            <Link
              href="/perfil"
              className="max-w-[9rem] truncate rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1 text-sm font-medium text-zinc-200 hover:border-amber-500/60"
            >
              {me.nickname}
            </Link>
            <form action={logout}>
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
              className="rounded-md bg-amber-500 px-3 py-1.5 font-display text-sm font-bold uppercase tracking-wider text-zinc-950 hover:bg-amber-400"
            >
              Entrar
            </Link>
          </>
        )}
      </div>
      {me && (
        <nav
          aria-label="Menu principal"
          className="mx-auto flex max-w-3xl gap-5 overflow-x-auto px-4 [scrollbar-width:none]"
        >
          <NavLink href="/lobbies">Lobbies</NavLink>
          <NavLink href="/ranking">Ranking</NavLink>
          <NavLink href="/partidas">Partidas</NavLink>
          <NavLink href="/temporadas">Temporadas</NavLink>
          <NavLink href="/conquistas">Conquistas</NavLink>
          <NavLink href="/mapas">Mapas</NavLink>
          <NavLink href="/montar-times">Montar times</NavLink>
          <NavLink href="/ajuda">Ajuda</NavLink>
          {hasRole(me.role, "organizer") && <NavLink href="/admin/punicoes">Punições</NavLink>}
          {hasRole(me.role, "admin") && (
            <>
              <NavLink href="/admin/jogadores">Jogadores</NavLink>
              <NavLink href="/admin/convites">Convites</NavLink>
              <NavLink href="/admin/servidores">Servidores</NavLink>
            </>
          )}
        </nav>
      )}
    </header>
  );
}
