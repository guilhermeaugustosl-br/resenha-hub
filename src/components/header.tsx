import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { getCurrentPlayer } from "@/lib/auth";
import { hasRole } from "@/lib/permissions";

export async function Header() {
  const me = await getCurrentPlayer().catch(() => null);
  return (
    <header className="border-b border-zinc-800 bg-zinc-950">
      <nav className="mx-auto flex max-w-3xl items-center gap-4 px-4 py-3 text-sm">
        <Link href="/" className="mr-auto font-bold tracking-tight text-amber-500">
          RESENHA HUB
        </Link>
        {me ? (
          <>
            <Link href="/lobbies" className="text-zinc-300 hover:text-white">
              Lobbies
            </Link>
            {hasRole(me.role, "admin") && (
              <>
                <Link href="/admin/convites" className="text-zinc-300 hover:text-white">
                  Convites
                </Link>
                <Link href="/admin/servidores" className="text-zinc-300 hover:text-white">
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
          <Link href="/login" className="text-zinc-300 hover:text-white">
            Entrar
          </Link>
        )}
      </nav>
    </header>
  );
}
