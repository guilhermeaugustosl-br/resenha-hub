import { NotificationRow } from "@/components/notification-bell";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { KEEP_DAYS } from "@/lib/notifications";
import { listNotifications, markReadTx } from "@/lib/notifications-db";

export const metadata = { title: "Avisos · RESENHA HUB" };

export default async function AvisosPage() {
  const me = await requirePlayer();
  const db = getDb() as AnyDb;
  const rows = await listNotifications(db, me.id, 100);
  // Abrir a página conta como ler.
  await markReadTx(db, me.id);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">Avisos</h1>
        <p className="text-sm text-zinc-400">
          Lobby aberto, vaga liberada, check-in, partida liberada, resultado, conquistas e punições.
          Ficam aqui por {KEEP_DAYS} dias.
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-6 text-center text-sm text-zinc-400">
          Nenhum aviso ainda.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-800/80 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/70">
          {rows.map((r) => (
            <NotificationRow
              key={r.id}
              n={{
                id: r.id,
                kind: r.kind,
                title: r.title,
                body: r.body,
                href: r.href,
                read: !!r.readAt,
                createdAt: r.createdAt.toISOString(),
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
