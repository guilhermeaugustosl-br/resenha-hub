import Link from "next/link";
import { PlayerAvatar } from "@/components/player-avatar";
import { logout } from "@/app/actions/auth";
import { getCurrentPlayer } from "@/lib/auth";
import { hasRole } from "@/lib/permissions";
import { MenuChegada } from "@/app/chegada/rolar";
import { Logo } from "@/components/logo";
import { MobileNav, type NavGroup, type NavItem } from "@/components/mobile-nav";
import { ButtonLink } from "@/components/ui";
import { NavLink } from "@/components/nav-link";
import { NavMore } from "@/components/nav-more";
import { FaixaDoMix } from "@/components/faixa-do-mix";
import { GlobalSearch, SearchBarButton, SearchIconButton } from "@/components/global-search";
import { OnlineBadge } from "@/components/online";
import { HelpMenu } from "@/components/help-menu";
import { NotificationBell } from "@/components/notification-bell";
import { InstallAppButton } from "@/components/install-app";
import { getDb } from "@/db";
import type { AnyDb } from "@/lib/lobby-db";
import { tsServer } from "@/lib/teamspeak-db";
import { isNewPlayer } from "@/lib/tours";
import { unreadCount } from "@/lib/notifications-db";

/**
 * O que se usa em todo mix. No computador fica no topo; no celular, os 3 primeiros vão
 * para a barra de baixo. O resto fica em "Mais", por assunto: nenhum menu passa de 7 opções.
 */
const MAIN: NavItem[] = [
  { href: "/lobbies", label: "Lobbies" },
  { href: "/agenda", label: "Agenda" },
  { href: "/ranking", label: "Ranking" },
  { href: "/partidas", label: "Partidas" },
  { href: "/comunidade", label: "Comunidade" },
];
const COMPETITION: NavItem[] = [
  { href: "/temporadas", label: "Temporadas" },
  { href: "/conquistas", label: "Conquistas" },
  { href: "/mapas", label: "Mapas" },
];
const TOOLS: NavItem[] = [
  { href: "/montar-times", label: "Montar times" },
  { href: "/ajuda", label: "Ajuda" },
];

export async function Header() {
  const me = await getCurrentPlayer().catch(() => null);
  // Sem login não abre o banco: as páginas públicas são geradas no build, sem ele.
  const [unread, ts] = me
    ? await Promise.all([
        unreadCount(getDb() as AnyDb, me.id).catch(() => 0),
        tsServer(getDb() as AnyDb).catch(() => null),
      ])
    : [0, null];
  // Tudo de organizador/admin fica no Gerenciamento interno (/admin), com abas.
  const admin: NavItem[] =
    me && hasRole(me.role, "organizer") ? [{ href: "/admin", label: "Gerenciamento interno" }] : [];
  const [lobbies, agenda, rankingItem, partidas, comunidade] = MAIN;
  const mobileMore: NavGroup[] = [
    { title: "Competição", items: [partidas, ...COMPETITION] },
    { title: "Resenha", items: [comunidade, ...TOOLS] },
    { title: "Conta", items: [{ href: "/perfil", label: "Meu perfil" }, ...admin] },
  ];

  return (
    <>
      <header className="[view-transition-name:topo] sticky top-0 z-20 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5 md:pb-1">
          <Link href="/" className="aperta mr-auto" aria-label="RESENHA HUB, página inicial">
            <Logo />
          </Link>
          {me ? (
            <>
              <span className="hidden text-sm sm:inline">
                <OnlineBadge meId={me.id} />
              </span>
              {admin.length > 0 && (
                <Link
                  href="/admin"
                  title="Gerenciamento interno"
                  className="relative hidden items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-sm font-medium text-zinc-300 after:absolute after:-inset-1.5 hover:border-amber-500/60 hover:text-amber-300 md:flex"
                >
                  <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" strokeLinecap="round" />
                    <circle cx="16" cy="6" r="2" />
                    <circle cx="10" cy="12" r="2" />
                    <circle cx="18" cy="18" r="2" />
                  </svg>
                  Gerenciamento interno
                </Link>
              )}
              <InstallAppButton
                desktopOnlyWhenReady
                className="relative hidden items-center gap-1.5 rounded-full border border-amber-500/50 bg-amber-500/10 px-3 py-1.5 after:absolute after:-inset-1.5 text-sm font-medium text-amber-300 hover:bg-amber-500/20 md:flex"
              />
              <SearchIconButton />
              <HelpMenu role={me.role} ts={!!ts} newPlayerId={isNewPlayer(me.createdAt) ? me.id : undefined} />
              <NotificationBell meId={me.id} initialUnread={unread} />
              <Link
                href="/perfil"
                aria-label={`Meu perfil (${me.nickname})`}
                className="relative flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900 py-1 after:absolute after:-inset-1 pr-1 pl-1 text-sm font-medium text-zinc-200 hover:border-amber-500/60 sm:pr-3"
              >
                <PlayerAvatar nickname={me.nickname} url={me.avatarUrl} className="size-7 bg-amber-500 text-sm text-zinc-950" />
                <span className="hidden max-w-[9rem] truncate sm:inline">{me.nickname}</span>
              </Link>
              <form action={logout} className="hidden md:block">
                <button className="min-h-11 text-sm text-zinc-300 hover:text-zinc-100">Sair</button>
              </form>
            </>
          ) : (
            <>
              <MenuChegada />
              <Link href="/ajuda" className="inline-flex min-h-11 items-center text-sm text-zinc-300 transition-colors hover:text-zinc-100 active:text-amber-300">
                Ajuda
              </Link>
              <ButtonLink href="/login" variant="secundario">
                Entrar
              </ButtonLink>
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
            <NavMore
              groups={[
                { title: "Competição", items: COMPETITION },
                { title: "Ferramentas", items: TOOLS },
              ]}
            />
            <SearchBarButton />
          </nav>
        )}
      </header>
      {me && <GlobalSearch role={me.role} />}
      {me && <FaixaDoMix meId={me.id} />}
      {me && (
        <MobileNav
          main={[{ href: "/", label: "Início" }, lobbies, agenda, rankingItem]}
          more={mobileMore}
        />
      )}
    </>
  );
}
