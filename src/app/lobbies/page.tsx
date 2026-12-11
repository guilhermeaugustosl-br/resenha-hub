import { desc, eq, inArray, sql } from "drizzle-orm";
import Link from "next/link";
import { PracticeBadge } from "@/components/practice-badge";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { dateTimeBR, formatLabel } from "@/lib/format";
import { statusLabel } from "@/lib/lobby";
import { hasRole } from "@/lib/permissions";

export const metadata = { title: "Lobbies · RESENHA HUB" };

export default async function LobbiesPage() {
  const me = await requirePlayer();
  const l = schema.lobbies;
  const lp = schema.lobbyPlayers;
  const rows = await getDb()
    .select({
      id: l.id,
      status: l.status,
      format: l.format,
      practice: l.practice,
      maxPlayers: l.maxPlayers,
      scheduledAt: l.scheduledAt,
      createdAt: l.createdAt,
      organizer: schema.players.nickname,
      confirmed: sql<number>`(select count(*)::int from ${lp} where ${lp.lobbyId} = ${l.id} and not ${lp.waitlist})`,
      waiting: sql<number>`(select count(*)::int from ${lp} where ${lp.lobbyId} = ${l.id} and ${lp.waitlist})`,
      iAmIn: sql<boolean>`exists(select 1 from ${lp} where ${lp.lobbyId} = ${l.id} and ${lp.playerId} = ${me.id})`,
    })
    .from(l)
    .leftJoin(schema.players, eq(schema.players.id, l.createdBy))
    .where(inArray(l.status, ["open", "full", "balancing", "veto", "live"]))
    .orderBy(sql`${l.scheduledAt} asc nulls last`, desc(l.createdAt))
    .limit(30);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Lobbies</h1>
        {hasRole(me.role, "organizer") && (
          <Link href="/lobbies/novo" className="rounded-md bg-amber-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-amber-400">
            Criar lobby
          </Link>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-800 p-8 text-center text-zinc-500">
          Nenhum lobby aberto agora.{" "}
          {hasRole(me.role, "organizer") ? "Crie o primeiro!" : "Os organizadores avisam quando abrir."}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Link
                href={`/lobbies/${r.id}`}
                className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 hover:border-amber-500/60"
              >
                {/* Celular: título e vagas na mesma linha; detalhes embaixo. */}
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 font-semibold">
                    {r.scheduledAt ? dateTimeBR.format(r.scheduledAt) : "Sem horário marcado"} · {formatLabel[r.format]}
                  </span>
                  <span className="shrink-0 rounded-full bg-zinc-800 px-3 py-1 text-sm font-semibold tabular-nums">
                    {r.confirmed}/{r.maxPlayers}
                    {r.waiting > 0 && <span className="font-normal text-zinc-400"> +{r.waiting} na fila</span>}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  {r.practice && <PracticeBadge />}
                  <span className="text-zinc-400">{statusLabel[r.status]}</span>
                  <span className="text-zinc-500">por {r.organizer ?? "—"}</span>
                  {r.iAmIn && (
                    <span className="ml-auto rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-400">
                      você está dentro
                    </span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
