import Link from "next/link";
import { purgeTestData } from "@/app/actions/admin";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { RP_BASE } from "@/lib/balance";
import { rpLedger } from "@/lib/rp";
import { ratingToLevel } from "@/lib/levels";
import type { AnyDb } from "@/lib/lobby-db";
import { canManageUser, ROLES, roleLabel, type Role } from "@/lib/permissions";
import { countTestPlayers, listAdminUsers } from "@/lib/users-admin-db";
import { UserRowActions } from "./user-actions";

export const metadata = { title: "Usuários · RESENHA HUB" };

const roleTone: Record<Role, string> = {
  superadmin: "border-fuchsia-600/60 text-fuchsia-300",
  admin: "border-amber-600/60 text-amber-300",
  organizer: "border-sky-700/60 text-sky-300",
  member: "border-zinc-700 text-zinc-400",
};

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await requirePlayer("admin");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 60) : "";
  const papel = typeof sp.papel === "string" && (ROLES as string[]).includes(sp.papel) ? (sp.papel as Role) : undefined;
  const db = getDb() as AnyDb;
  const [rows, tests, ledger] = await Promise.all([
    listAdminUsers(db, { q, role: papel }),
    countTestPlayers(db),
    rpLedger(db),
  ]);
  const input = "rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-500";

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold">Usuários</h1>
        <p className="text-sm text-zinc-400">
          Engrenagem edita apelido, SteamID64, papel e nível inicial. O X exclui: a pessoa não entra mais e o
          histórico de partidas continua. Admin cuida de jogadores e organizadores; só o superadmin mexe em admins.
        </p>
      </div>

      <form className="flex flex-wrap gap-2" role="search">
        <input
          name="q"
          defaultValue={q}
          placeholder="Pesquisar por apelido, e-mail ou SteamID64"
          aria-label="Pesquisar"
          className={`${input} w-full sm:w-auto sm:min-w-0 sm:flex-1`}
        />
        <select name="papel" defaultValue={papel ?? ""} aria-label="Filtrar por papel" className={`${input} flex-1 sm:flex-none`}>
          <option value="">Todos os papéis</option>
          {[...ROLES].reverse().map((r) => (
            <option key={r} value={r}>
              {roleLabel[r]}
            </option>
          ))}
        </select>
        <button className="rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold hover:border-amber-500">
          Filtrar
        </button>
        {(q || papel) && (
          <Link href="/admin/usuarios" className="self-center text-sm text-zinc-400 hover:text-white">
            Limpar
          </Link>
        )}
      </form>

      <div className="overflow-x-auto rounded-xl border border-zinc-800">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-900/80 font-display text-xs uppercase tracking-wider text-zinc-400">
            <tr>
              <th scope="col" className="px-3 py-2.5">Ações</th>
              <th scope="col" className="px-3 py-2.5">Apelido</th>
              <th scope="col" className="hidden px-3 py-2.5 md:table-cell">E-mail</th>
              <th scope="col" className="px-3 py-2.5">Papel</th>
              <th scope="col" className="hidden px-3 py-2.5 sm:table-cell">Nível</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-zinc-900/40">
                <td className="px-3 py-2">
                  <UserRowActions id={r.id} nickname={r.nickname} canManage={canManageUser(me, r)} />
                </td>
                <td className="px-3 py-2">
                  <Link href={`/jogadores/${r.id}`} className="font-semibold hover:text-amber-300">
                    {r.nickname}
                  </Link>
                  {r.id === me.id && <span className="ml-1 text-xs text-zinc-500">(você)</span>}
                  {r.status === "suspended" && <span className="ml-1 text-xs text-red-400">suspenso</span>}
                  <span className="block truncate text-xs text-zinc-500 md:hidden">{r.email ?? "sem login"}</span>
                </td>
                <td className="hidden max-w-64 truncate px-3 py-2 text-zinc-400 md:table-cell">
                  {r.email ?? <span className="text-zinc-600">sem login</span>}
                </td>
                <td className="px-3 py-2">
                  <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${roleTone[r.role]}`}>
                    {roleLabel[r.role]}
                  </span>
                </td>
                <td className="hidden px-3 py-2 tabular-nums text-zinc-400 sm:table-cell">
                  Nível {ratingToLevel(r.mu)} · {ledger.total.get(r.id) ?? RP_BASE} RP · {r.games}{" "}
                  {r.games === 1 ? "jogo" : "jogos"}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-zinc-500">
                  Ninguém encontrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-center text-sm text-zinc-500">
        {rows.length} {rows.length === 1 ? "usuário" : "usuários"}
        {q || papel ? " no filtro" : ""}
      </p>

      <section className="rounded-xl border border-zinc-800 p-4">
        <h2 className="section-title mb-1">Jogadores de teste</h2>
        <p className="mb-3 text-sm text-zinc-400">
          Existem {tests} jogadores de teste. Para criá-los, abra um lobby e use “Completar com jogadores de teste”.
          Apagar remove os jogadores de teste, os lobbies e as partidas em que eles estavam, e devolve o RP dos
          jogadores reais ao valor de antes.
        </p>
        <form action={purgeTestData}>
          <button
            disabled={tests === 0}
            className="rounded-md border border-red-800 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/10 disabled:opacity-40"
          >
            Apagar dados de teste
          </button>
        </form>
      </section>
    </div>
  );
}
