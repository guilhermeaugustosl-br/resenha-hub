import { notFound } from "next/navigation";
import { setPlayerLevel } from "@/app/actions/admin";
import { MoreLink } from "@/components/data";
import { PageHeader } from "@/components/page-header";
import { Alert, Badge, Button, Card, Select } from "@/components/ui";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { RP_BASE } from "@/lib/balance";
import { rpLedger } from "@/lib/rp";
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
  const [u, ledger] = await Promise.all([getAdminUser(getDb() as AnyDb, id), rpLedger(getDb() as AnyDb)]);
  if (!u || u.isTest) notFound();
  const can = canManageUser(me, u);
  const level = ratingToLevel(u.mu);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={u.nickname} actions={<MoreLink href={`/jogadores/${u.id}`}>Ver perfil público</MoreLink>}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <Badge>{roleLabel[u.role]}</Badge>
          <span className="wrap-anywhere">{u.email ?? "sem login"}</span>
          <span>
            Desde {fmt.format(u.createdAt)} · Nível {level} · {ledger.total.get(u.id) ?? RP_BASE} RP · {u.games}{" "}
            {u.games === 1 ? "partida" : "partidas"}
          </span>
        </div>
      </PageHeader>

      {!can ? (
        <Alert kind="info">
          {u.id === me.id
            ? "Para mudar seus próprios dados, use Meu perfil. Seu papel só outro superior pode mudar."
            : `Você não pode editar um ${roleLabel[u.role].toLowerCase()}. Só quem está acima na hierarquia mexe aqui.`}
        </Alert>
      ) : (
        <>
          <Card title="Dados">
            <EditDataForm id={u.id} nickname={u.nickname} steamId64={u.steamId64} />
          </Card>
          <Card title="Papel">
            <p className="mb-4 max-w-prose text-sm text-zinc-300">
              {me.role === "superadmin"
                ? "Como superadmin, você pode tornar alguém jogador, organizador ou admin."
                : "Admin alterna entre jogador e organizador. Para promover a admin, fale com um superadmin."}
            </p>
            <RoleForm id={u.id} role={u.role} roles={assignableRoles(me.role)} />
          </Card>
          <Card title="Nível inicial">
            <p className="mb-4 max-w-prose text-sm text-zinc-300">
              {u.games === 0
                ? "Antes da primeira partida, o nível só troca o RP."
                : "Já jogou: refazer troca o RP de antes da 1ª partida e refaz as contas de todas as partidas desde então (fica na auditoria)."}
            </p>
            <form action={setPlayerLevel} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="playerId" value={u.id} />
              <div className="w-40">
                <Select label="Nível" name="level" defaultValue={level}>
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((l) => (
                    <option key={l} value={l}>
                      Nível {l}
                    </option>
                  ))}
                </Select>
              </div>
              <Button variant="secundario">{u.games === 0 ? "Salvar nível" : "Refazer"}</Button>
            </form>
          </Card>
          <Card title="Excluir">
            <p className="mb-4 max-w-prose text-sm text-zinc-300">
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
