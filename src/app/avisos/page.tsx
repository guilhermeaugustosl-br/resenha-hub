import { NotificationRow } from "@/components/notification-bell";
import { Empty } from "@/components/data";
import { PageHeader } from "@/components/page-header";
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
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <PageHeader title="Avisos">
        <p>
          Lobby aberto, vaga liberada, check-in, partida liberada, resultado, conquistas e faltas (comprometimento).
          Ficam aqui por {KEEP_DAYS} dias.
        </p>
      </PageHeader>
      {rows.length === 0 ? (
        <Empty>Nenhum aviso ainda.</Empty>
      ) : (
        <ul className="painel divide-y divide-zinc-700 overflow-hidden">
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
