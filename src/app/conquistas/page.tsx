import { Achievements } from "@/components/achievements";
import { PageHeader } from "@/components/page-header";
import { requirePlayer } from "@/lib/auth";

export const metadata = { title: "Conquistas · RESENHA HUB" };

export default async function AchievementsPage() {
  const me = await requirePlayer();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Minhas conquistas">
        Medalhas que você ganha jogando. Ace e MVP da partida dependem das estatísticas que o servidor manda.
      </PageHeader>
      <Achievements playerId={me.id} />
    </div>
  );
}
