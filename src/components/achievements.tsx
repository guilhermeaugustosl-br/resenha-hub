import { CELL } from "@/components/data";
import { Icon, type IconName } from "@/components/icons";
import { getDb } from "@/db";
import type { Achievement } from "@/lib/achievements";
import { playerAchievements } from "@/lib/achievements-db";
import { dateBR } from "@/lib/format";
import type { AnyDb } from "@/lib/lobby-db";

/** Lista de conquistas de um jogador (ganhas em destaque, as outras apagadas). */
export async function Achievements({ playerId }: { playerId: string }) {
  const list = await playerAchievements(getDb() as AnyDb, playerId);
  return <AchievementGrid list={list} />;
}

/** Ícone de cada conquista. Os avisos continuam com o emoji de `achievements.ts`. */
const ICON: Record<string, IconName> = {
  estreia: "ingresso",
  "primeira-vitoria": "medalha",
  "em-chamas": "chama",
  imparavel: "raio",
  zebra: "dado",
  capitao: "escudo",
  atropelo: "avanca",
  mvp: "estrela",
  ace: "mira",
  frequente: "agenda",
  veterano: "divisa",
  podio: "podio",
  campeao: "trofeu",
};

export function AchievementGrid({ list }: { list: Achievement[] }) {
  const earned = list.filter((a) => a.earnedAt);
  const locked = list.filter((a) => !a.earnedAt);
  return (
    <section className="flex flex-col gap-3" aria-label="Conquistas">
      <p className="text-sm text-zinc-300">
        {earned.length} de {list.length} conquistas
      </p>
      <ul className="painel grid overflow-hidden sm:grid-cols-2 md:grid-cols-3">
        {[...earned, ...locked].map((a) => {
          const got = !!a.earnedAt;
          return (
            <li key={a.code} className={`${CELL} flex items-start gap-3 p-4 ${got ? "bg-amber-500/10" : ""}`}>
              <Icon name={ICON[a.code] ?? "trofeu"} className={`size-6 ${got ? "text-amber-300" : "text-zinc-400"}`} />
              <div className="min-w-0 flex-1">
                <p className={`font-display text-lg leading-tight font-bold ${got ? "text-zinc-100" : "text-zinc-300"}`}>
                  {a.title}
                  {a.count > 1 && <span className="ml-2 text-base text-amber-300">×{a.count}</span>}
                </p>
                <p className="mt-0.5 text-sm text-zinc-300">{a.description}</p>
                {a.earnedAt ? (
                  <p className="mt-1 text-meta text-zinc-300">desde {dateBR.format(a.earnedAt)}</p>
                ) : (
                  a.progress && (
                    <div className="mt-2 flex items-center gap-2 text-meta text-zinc-400 tabular-nums">
                      <span aria-hidden className="h-1.5 flex-1 -skew-x-[24deg] bg-zinc-700">
                        <span className="block h-full bg-amber-500" style={{ width: `${(a.progress[0] / a.progress[1]) * 100}%` }} />
                      </span>
                      {a.progress[0]}/{a.progress[1]}
                    </div>
                  )
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
