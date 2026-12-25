import Link from "next/link";
import { purgeTestData } from "@/app/actions/admin";
import { TableBox } from "@/components/data";
import { PageHeader } from "@/components/page-header";
import { Badge, Button, ButtonLink, Field, Panel, Select } from "@/components/ui";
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

const roleTone = { superadmin: "azul", admin: "ouro", organizer: "neutro", member: null } as const;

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

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Usuários">
        <p>
          O botão de ajustes edita apelido, SteamID64, papel e nível inicial. O X exclui: a pessoa não entra mais e o
          histórico de partidas continua. Admin cuida de jogadores e organizadores; só o superadmin mexe em admins.
        </p>
      </PageHeader>

      <form className="grid gap-4 sm:grid-cols-[1fr_14rem_auto] sm:items-end" role="search">
        <Field label="Apelido, e-mail ou SteamID64" name="q" type="search" defaultValue={q} />
        <Select label="Mostrar papel" name="papel" defaultValue={papel ?? ""}>
          <option value="">Todos os papéis</option>
          {[...ROLES].reverse().map((r) => (
            <option key={r} value={r}>
              {roleLabel[r]}
            </option>
          ))}
        </Select>
        <div className="flex gap-3">
          <Button variant="secundario" className="flex-1">
            Filtrar
          </Button>
          {(q || papel) && (
            <ButtonLink variant="leve" href="/admin/usuarios">
              Limpar
            </ButtonLink>
          )}
        </div>
      </form>

      <TableBox>
        <table className="tabela">
          <thead>
            <tr>
              <th scope="col" className="text-left">Ações</th>
              <th scope="col" className="text-left">Apelido</th>
              <th scope="col" className="hidden text-left md:table-cell">E-mail</th>
              <th scope="col" className="text-left">Papel</th>
              <th scope="col" className="hidden sm:table-cell">Nível</th>
              <th scope="col" className="hidden sm:table-cell">RP</th>
              <th scope="col" className="hidden sm:table-cell">Partidas</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="text-left">
                  <UserRowActions id={r.id} nickname={r.nickname} canManage={canManageUser(me, r)} />
                </td>
                <td className="text-left">
                  <Link href={`/jogadores/${r.id}`} className="inline-flex min-h-11 items-center font-semibold hover:text-amber-300">
                    {r.nickname}
                  </Link>
                  {r.id === me.id && <span className="ml-1 text-meta text-zinc-400">(você)</span>}
                  {r.status === "suspended" && <span className="ml-1 text-meta text-ruim">suspenso</span>}
                  <span className="pointer-events-none -mt-3 block max-w-32 truncate pb-1 text-meta text-zinc-400 md:hidden">{r.email ?? "sem login"}</span>
                </td>
                <td className="hidden max-w-64 truncate text-left text-zinc-300 md:table-cell">
                  {r.email ?? <span className="text-zinc-400">sem login</span>}
                </td>
                <td className="text-left">
                  {roleTone[r.role] ? (
                    <Badge tone={roleTone[r.role]!}>{roleLabel[r.role]}</Badge>
                  ) : (
                    <span className="text-zinc-300">{roleLabel[r.role]}</span>
                  )}
                </td>
                <td className="hidden sm:table-cell">{ratingToLevel(r.mu)}</td>
                <td className="hidden sm:table-cell">{ledger.total.get(r.id) ?? RP_BASE}</td>
                <td className="hidden sm:table-cell">{r.games}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-zinc-300">
                  Ninguém encontrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableBox>
      <p className="text-center text-sm text-zinc-400">
        {rows.length} {rows.length === 1 ? "usuário" : "usuários"}
        {q || papel ? " no filtro" : ""}
      </p>

      <Panel>
        <h2 className="mb-2 text-xl font-bold">Jogadores de teste</h2>
        <p className="mb-4 max-w-prose text-sm text-zinc-300">
          Existem {tests} jogadores de teste. Para criá-los, abra um lobby e use “Completar com jogadores de teste”.
          Apagar remove os jogadores de teste, os lobbies e as partidas em que eles estavam, e devolve o RP dos
          jogadores reais ao valor de antes.
        </p>
        <form action={purgeTestData}>
          <Button variant="perigo" disabled={tests === 0}>
            Apagar dados de teste
          </Button>
        </form>
      </Panel>
    </div>
  );
}
