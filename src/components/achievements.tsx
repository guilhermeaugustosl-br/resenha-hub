import { AoVer } from "@/components/ao-ver";
import { CELL } from "@/components/data";
import type { IconName } from "@/components/icons";
import { Medal, type Metal } from "@/components/medal";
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

/** O metal diz o quanto é difícil: bronze no começo, ouro para poucos. */
const METAL: Record<string, Metal> = {
  estreia: "bronze",
  "primeira-vitoria": "bronze",
  capitao: "bronze",
  frequente: "bronze",
  "em-chamas": "prata",
  zebra: "prata",
  atropelo: "prata",
  mvp: "prata",
  podio: "prata",
  imparavel: "ouro",
  ace: "ouro",
  veterano: "ouro",
  campeao: "ouro",
};

export function AchievementGrid({ list }: { list: Achievement[] }) {
  const earned = list.filter((a) => a.earnedAt);
  const locked = list.filter((a) => !a.earnedAt);
  return (
    <section className="flex flex-col gap-3" aria-label="Conquistas">
      <p className="text-sm text-zinc-300">
        {earned.length} de {list.length} conquistas
      </p>
      <AoVer>
        <ul className="painel stagger grid grid-cols-2 overflow-hidden sm:grid-cols-3 md:grid-cols-4">
          {[...earned, ...locked].map((a) => {
            const got = !!a.earnedAt;
            return (
              <li key={a.code} className={`${CELL} flex flex-col items-center gap-1 px-3 py-5 text-center`}>
                <span className="relative mb-2">
                  <Medal icon={ICON[a.code] ?? "trofeu"} metal={METAL[a.code] ?? "bronze"} got={got} />
                  {a.count > 1 && (
                    <span className="absolute -right-2 -bottom-1 rounded-full bg-zinc-950 px-2 py-0.5 font-display text-sm leading-none font-bold text-amber-300 ring-1 ring-amber-500">
                      ×{a.count}
                    </span>
                  )}
                </span>
                <p className={`font-display text-lg leading-tight font-bold text-balance ${got ? "text-zinc-100" : "text-zinc-300"}`}>{a.title}</p>
                <p className="text-meta text-balance text-zinc-300">{a.description}</p>
                {a.earnedAt ? (
                  <p className="mt-auto pt-1 text-meta text-amber-300">desde {dateBR.format(a.earnedAt)}</p>
                ) : (
                  a.progress && (
                    <div className="mt-auto flex w-full max-w-32 items-center gap-2 pt-2 text-meta text-zinc-400 tabular-nums">
                      <span aria-hidden className="h-1.5 flex-1 -skew-x-[24deg] bg-zinc-700">
                        <span className="block h-full bg-amber-500" style={{ width: `${(a.progress[0] / a.progress[1]) * 100}%` }} />
                      </span>
                      {a.progress[0]}/{a.progress[1]}
                    </div>
                  )
                )}
              </li>
            );
          })}
        </ul>
      </AoVer>
    </section>
  );
}
