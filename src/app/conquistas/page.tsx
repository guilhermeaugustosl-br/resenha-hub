import { Achievements } from "@/components/achievements";
import { requirePlayer } from "@/lib/auth";

export const metadata = { title: "Conquistas · RESENHA HUB" };

export default async function AchievementsPage() {
  const me = await requirePlayer();
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">Minhas conquistas</h1>
        <p className="text-sm text-zinc-400">
          Medalhas que você ganha jogando. Ace e MVP da partida dependem das
          estatísticas que o servidor manda.
        </p>
      </div>
      <Achievements playerId={me.id} />
    </div>
  );
}
