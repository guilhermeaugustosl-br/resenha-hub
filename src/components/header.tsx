import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { getCurrentPlayer } from "@/lib/auth";
import { hasRole } from "@/lib/permissions";
import { OnlineBadge } from "./online";

export async function Header() {
  const me = await getCurrentPlayer().catch(() => null);
  return (
    <header className="border-b border-zinc-800 bg-zinc-950">
      <nav className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
        <Link
          href="/"
          className="mr-auto font-bold tracking-tight text-amber-500"
        >
          RESENHA HUB
        </Link>
        {me ? (
          <>
            <Link href="/lobbies" className="text-zinc-300 hover:text-white">
              Lobbies
            </Link>
            <Link href="/ranking" className="text-zinc-300 hover:text-white">
              Ranking
            </Link>
            <Link href="/partidas" className="text-zinc-300 hover:text-white">
              Partidas
            </Link>
            <Link href="/mapas" className="text-zinc-300 hover:text-white">
              Mapas
            </Link>
            <Link href="/montar-times" className="text-zinc-300 hover:text-white">
              Montar times
            </Link>
            <OnlineBadge meId={me.id} />
            <Link href="/ajuda" className="text-zinc-300 hover:text-white">
              Ajuda
            </Link>
            {hasRole(me.role, "organizer") && (
              <Link
                href="/admin/punicoes"
                className="text-zinc-300 hover:text-white"
              >
                Punições
              </Link>
            )}
            {hasRole(me.role, "admin") && (
              <>
                <Link
                  href="/admin/jogadores"
                  className="text-zinc-300 hover:text-white"
                >
                  Jogadores
                </Link>
                <Link
                  href="/admin/convites"
                  className="text-zinc-300 hover:text-white"
                >
                  Convites
                </Link>
                <Link
                  href="/admin/servidores"
                  className="text-zinc-300 hover:text-white"
                >
                  Servidores
                </Link>
              </>
            )}
            <Link href="/perfil" className="text-zinc-300 hover:text-white">
              {me.nickname}
            </Link>
            <form action={logout}>
              <button className="text-zinc-500 hover:text-white">Sair</button>
            </form>
          </>
        ) : (
          <>
            <Link href="/ajuda" className="text-zinc-300 hover:text-white">
              Ajuda
            </Link>
            <Link href="/login" className="text-zinc-300 hover:text-white">
              Entrar
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
