import { PageHero } from "@/components/page-hero";
import { Achievements } from "@/components/achievements";
import { requirePlayer } from "@/lib/auth";

export const metadata = { title: "Conquistas · RESENHA HUB" };

export default async function AchievementsPage() {
  const me = await requirePlayer();
  return (
    <div className="flex flex-col gap-4">
      <PageHero map="vertigo" kicker="Parede de medalhas" title="Minhas conquistas">
        Medalhas que você ganha jogando. Ace e MVP da partida dependem das
          estatísticas que o servidor manda.
      </PageHero>
      <Achievements playerId={me.id} />
    </div>
  );
}
