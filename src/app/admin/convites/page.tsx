import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { confirmEmailManually, revokeInvite } from "@/app/actions/invites";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { unconfirmedUsers } from "@/lib/email-confirmation";
import type { AnyDb } from "@/lib/lobby-db";
import { assignableRoles, roleLabel } from "@/lib/permissions";
import { Empty, LIST } from "@/components/data";
import { PageHeader } from "@/components/page-header";
import { Badge, Button, Card } from "@/components/ui";
import { InviteForm } from "./invite-form";

export const metadata = { title: "Convites · RESENHA HUB" };

const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

function statusOf(inv: { usedAt: Date | null; revokedAt: Date | null; expiresAt: Date }) {
  if (inv.usedAt) return "Usado";
  if (inv.revokedAt) return "Revogado";
  if (inv.expiresAt.getTime() < Date.now()) return "Vencido";
  return "Ativo";
}

const STATUS_TONE = { Ativo: "ok", Usado: "neutro", Revogado: "ruim", Vencido: "neutro", "Falta e-mail": "ouro" } as const;

export default async function InvitesPage() {
  const me = await requirePlayer("admin");
  const i = schema.invites;
  const creator = alias(schema.players, "creator");
  const user = alias(schema.players, "user");
  const rows = await getDb()
    .select({
      id: i.id,
      role: i.role,
      expiresAt: i.expiresAt,
      usedAt: i.usedAt,
      revokedAt: i.revokedAt,
      createdAt: i.createdAt,
      createdBy: creator.nickname,
      usedBy: user.nickname,
      usedByPlayerId: user.id,
      usedByUserId: user.userId,
    })
    .from(i)
    .leftJoin(creator, eq(creator.id, i.createdBy))
    .leftJoin(user, eq(user.id, i.usedBy))
    .orderBy(desc(i.createdAt))
    .limit(50);
  // Contas criadas por convite que ainda não abriram o link do e-mail.
  const pending = new Set(
    (
      await unconfirmedUsers(
        getDb() as AnyDb,
        rows.flatMap((r) => (r.usedByUserId ? [r.usedByUserId] : [])),
      ).catch(() => [])
    ).map((u) => u.id),
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Convites">Cada link cria uma conta e funciona uma única vez.</PageHeader>
      <Card title="Novo convite">
        <InviteForm roles={assignableRoles(me.role)} />
      </Card>
      <section>
        <h2 className="section-title mb-3 text-xl">Últimos convites</h2>
        {rows.length === 0 ? (
          <Empty>Nenhum convite ainda.</Empty>
        ) : (
          <ul className={LIST}>
            {rows.map((r) => {
              const waiting = !!r.usedByUserId && pending.has(r.usedByUserId);
              const status = waiting ? "Falta e-mail" : statusOf(r);
              return (
                <li key={r.id} className="flex flex-wrap min-h-14 items-center gap-x-4 gap-y-1 px-4 py-1.5 max-sm:py-3 text-sm">
                  <span className="w-24">
                    <Badge tone={STATUS_TONE[status]}>{status}</Badge>
                  </span>
                  <span className="text-zinc-100">{roleLabel[r.role]}</span>
                  <span className="text-zinc-300">
                    {r.usedBy ? `usado por ${r.usedBy}` : `vence ${fmt.format(r.expiresAt)}`}
                  </span>
                  <span className="text-zinc-400 sm:ml-auto">por {r.createdBy ?? "—"}</span>
                  {waiting && (
                    <form action={confirmEmailManually}>
                      <input type="hidden" name="playerId" value={r.usedByPlayerId ?? ""} />
                      <Button variant="secundario" title="Só se você tiver certeza de que o e-mail é dele">
                        Confirmar na mão
                      </Button>
                    </form>
                  )}
                  {status === "Ativo" && (
                    <form action={revokeInvite}>
                      <input type="hidden" name="id" value={r.id} />
                      <Button variant="perigo">Revogar</Button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
