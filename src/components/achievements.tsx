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

export function AchievementGrid({ list }: { list: Achievement[] }) {
  const earned = list.filter((a) => a.earnedAt);
  const locked = list.filter((a) => !a.earnedAt);
  return (
    <section className="flex flex-col gap-3" aria-label="Conquistas">
      <p className="text-sm text-zinc-400">
        {earned.length} de {list.length} conquistas
      </p>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {[...earned, ...locked].map((a) => (
          <li
            key={a.code}
            className={`flex items-start gap-3 rounded-xl border px-3 py-3 ${
              a.earnedAt
                ? "border-amber-500/40 bg-amber-500/10"
                : "border-zinc-800 bg-zinc-900/40 opacity-60"
            }`}
          >
            <span
              className={`text-2xl leading-none ${a.earnedAt ? "" : "grayscale"}`}
              aria-hidden
            >
              {a.icon}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-baseline gap-2">
                <span
                  className={`font-semibold ${a.earnedAt ? "text-amber-400" : "text-zinc-300"}`}
                >
                  {a.title}
                </span>
                {a.count > 1 && (
                  <span className="rounded bg-amber-500/20 px-1.5 text-xs font-semibold text-amber-300">
                    ×{a.count}
                  </span>
                )}
              </span>
              <span className="text-xs text-zinc-400">{a.description}</span>
              {a.earnedAt ? (
                <span className="text-xs text-zinc-500">
                  desde {dateBR.format(a.earnedAt)}
                </span>
              ) : (
                a.progress && (
                  <span className="mt-1 flex items-center gap-2 text-xs text-zinc-500">
                    <span className="h-1.5 flex-1 overflow-hidden rounded bg-zinc-800">
                      <span
                        className="block h-full bg-amber-500"
                        style={{
                          width: `${(a.progress[0] / a.progress[1]) * 100}%`,
                        }}
                      />
                    </span>
                    {a.progress[0]}/{a.progress[1]}
                  </span>
                )
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
