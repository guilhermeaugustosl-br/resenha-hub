import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { DEFAULT_RATING } from "@/lib/levels";
import { displayRating, toRp } from "@/lib/balance";
import { nomePatente, patente, PATENTES_VISIVEIS } from "@/lib/patentes";
import { playerCards } from "@/lib/player-card-db";
import { pessoasParaSortear } from "@/lib/montar-times-db";
import { MontarTimes } from "./montar-times";

export const metadata = { title: "Montar times · RESENHA HUB" };

export default async function MontarTimesPage() {
  const me = await requirePlayer();
  const db = getDb() as AnyDb;
  const rows = await pessoasParaSortear(db);
  // RP (ou patente), funções e card de stats de todos numa leitura agrupada só.
  const cards = await playerCards(db, rows.map((r) => r.id));
  const calibrando = nomePatente(patente({ ...DEFAULT_RATING, jogadas: 0 }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">Montar times</h1>
        <p className="text-sm text-zinc-400">
          Marque quem vai jogar e sorteie dois times equilibrados pelo RP. Nada fica salvo: serve para combinar no
          grupo. Para jogar valendo ranking, crie um lobby.
        </p>
      </div>
      <MontarTimes
        meId={me.id}
        pessoas={rows.map((r) => ({
          id: r.id,
          nickname: r.nickname,
          mu: r.mu,
          sigma: r.sigma,
          patente: (() => {
            if (!PATENTES_VISIVEIS) return `${toRp(cards.get(r.id)?.rating ?? displayRating(r.mu, r.sigma))} RP`;
            const pat = cards.get(r.id)?.patente;
            return pat ? nomePatente(pat) : calibrando;
          })(),
        }))}
        cards={Object.fromEntries(cards)}
      />
    </div>
  );
}
