import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { revokeInvite } from "@/app/actions/invites";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { roleLabel } from "@/lib/permissions";
import { Card } from "@/components/ui";
import { InviteForm } from "./invite-form";

export const metadata = { title: "Convites · RESENHA HUB" };

const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

function statusOf(inv: { usedAt: Date | null; revokedAt: Date | null; expiresAt: Date }) {
  if (inv.usedAt) return "Usado";
  if (inv.revokedAt) return "Revogado";
  if (inv.expiresAt.getTime() < Date.now()) return "Vencido";
  return "Ativo";
}

export default async function InvitesPage() {
  await requirePlayer("admin");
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
    })
    .from(i)
    .leftJoin(creator, eq(creator.id, i.createdBy))
    .leftJoin(user, eq(user.id, i.usedBy))
    .orderBy(desc(i.createdAt))
    .limit(50);

  return (
    <div className="flex flex-col gap-6">
      <Card title="Novo convite">
        <InviteForm />
      </Card>
      <section>
        <h2 className="mb-3 text-xl font-bold">Últimos convites</h2>
        {rows.length === 0 ? (
          <p className="text-zinc-500">Nenhum convite ainda.</p>
        ) : (
          <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
            {rows.map((r) => {
              const status = statusOf(r);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                  <span className="w-20 font-medium">{status}</span>
                  <span className="text-zinc-400">{roleLabel[r.role]}</span>
                  <span className="text-zinc-500">
                    {r.usedBy ? `usado por ${r.usedBy}` : `vence ${fmt.format(r.expiresAt)}`}
                  </span>
                  <span className="ml-auto text-zinc-600">por {r.createdBy ?? "—"}</span>
                  {status === "Ativo" && (
                    <form action={revokeInvite}>
                      <input type="hidden" name="id" value={r.id} />
                      <button className="text-red-400 hover:text-red-300">Revogar</button>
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
