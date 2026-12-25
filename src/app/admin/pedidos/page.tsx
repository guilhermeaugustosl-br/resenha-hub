import { PageHeader } from "@/components/page-header";
import { getDb } from "@/db";
import { listAccessRequests } from "@/lib/access-requests";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { RequestList } from "./request-list";

export const metadata = { title: "Pedidos de acesso · RESENHA HUB" };

export default async function AccessRequestsPage() {
  await requirePlayer("admin");
  const { pending, decided } = await listAccessRequests(getDb() as AnyDb);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Pedidos de acesso">
        Quem usou o botão Pedir acesso na tela de entrar. Ao aprovar, a pessoa recebe um link para criar a conta como
        jogador, que vale por 7 dias.
      </PageHeader>
      <RequestList pending={pending} decided={decided} />
    </div>
  );
}
