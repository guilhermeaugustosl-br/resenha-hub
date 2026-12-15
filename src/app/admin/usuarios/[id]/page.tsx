import Link from "next/link";
import { notFound } from "next/navigation";
import { setPlayerLevel } from "@/app/actions/admin";
import { Card } from "@/components/ui";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { displayRating } from "@/lib/balance";
import { ratingToLevel } from "@/lib/levels";
import type { AnyDb } from "@/lib/lobby-db";
import { assignableRoles, canManageUser, roleLabel } from "@/lib/permissions";
import { getAdminUser } from "@/lib/users-admin-db";
import { DeleteForm, EditDataForm, RoleForm } from "../user-actions";

export const metadata = { title: "Editar usuário · RESENHA HUB" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function EditUserPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePlayer("admin");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const u = await getAdminUser(getDb() as AnyDb, id);
  if (!u || u.isTest) notFound();
  const can = canManageUser(me, u);
  const level = ratingToLevel(u.mu);

  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/usuarios" className="text-sm text-zinc-400 hover:text-white">
        ← Usuários
      </Link>
      <section className="surface flex flex-wrap items-center gap-x-6 gap-y-1 p-5">
        <h1 className="text-2xl font-bold">{u.nickname}</h1>
        <span className="text-sm text-zinc-400">{roleLabel[u.role]}</span>
        <span className="text-sm text-zinc-400">{u.email ?? "sem login"}</span>
        <span className="text-sm text-zinc-500">
          Desde {fmt.format(u.createdAt)} · Nível {level} · rating {displayRating(u.mu, u.sigma).toFixed(1)} · {u.games}{" "}
          {u.games === 1 ? "jogo" : "jogos"}
        </span>
        <Link href={`/jogadores/${u.id}`} className="text-sm text-amber-400 hover:text-amber-300">
          Ver perfil público
        </Link>
      </section>

      {!can ? (
        <p className="rounded-xl border border-zinc-800 p-4 text-sm text-zinc-400">
          {u.id === me.id
            ? "Para mudar seus próprios dados, use Meu perfil. Seu papel só outro superior pode mudar."
            : `Você não pode editar um ${roleLabel[u.role].toLowerCase()}. Só quem está acima na hierarquia mexe aqui.`}
        </p>
      ) : (
        <>
          <Card title="Dados">
            <EditDataForm id={u.id} nickname={u.nickname} steamId64={u.steamId64} />
          </Card>
          <Card title="Papel">
            <p className="mb-3 text-sm text-zinc-400">
              {me.role === "superadmin"
                ? "Como superadmin, você pode tornar alguém jogador, organizador ou admin."
                : "Admin alterna entre jogador e organizador. Para promover a admin, fale com um superadmin."}
            </p>
            <RoleForm id={u.id} role={u.role} roles={assignableRoles(me.role)} />
          </Card>
          <Card title="Nível inicial">
            <p className="mb-3 text-sm text-zinc-400">
              {u.games === 0
                ? "Antes da primeira partida, o nível só troca o rating."
                : "Já jogou: refazer troca o rating de antes da 1ª partida e refaz as contas de todas as partidas desde então (fica na auditoria)."}
            </p>
            <form action={setPlayerLevel} className="flex items-center gap-2">
              <input type="hidden" name="playerId" value={u.id} />
              <select
                name="level"
                defaultValue={level}
                aria-label="Nível inicial"
                className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
              >
                {Array.from({ length: 10 }, (_, i) => i + 1).map((l) => (
                  <option key={l} value={l}>
                    Nível {l}
                  </option>
                ))}
              </select>
              <button className="rounded-md border border-amber-600/70 px-4 py-2 text-sm font-semibold text-amber-300 hover:bg-amber-500/10">
                {u.games === 0 ? "Salvar nível" : "Refazer"}
              </button>
            </form>
          </Card>
          <Card title="Excluir">
            <p className="mb-3 text-sm text-zinc-400">
              A pessoa sai da lista e não consegue mais entrar. Partidas, ranking antigo e auditoria continuam com o
              apelido dela. Se estiver num lobby em andamento, tire do lobby antes.
            </p>
            <DeleteForm id={u.id} nickname={u.nickname} />
          </Card>
        </>
      )}
    </div>
  );
}
