import Link from "next/link";
import { PatenteBadge } from "@/components/patente";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { patentes } from "@/lib/patentes-db";
import { ranking } from "@/lib/ranking-db";
import { MIN_MATCHES_FOR_AVERAGES, pickHighlights } from "@/lib/stats";
import { statsByPlayer } from "@/lib/stats-db";

export const metadata = { title: "Ranking · RESENHA HUB" };

const n1 = (x: number | null | undefined) =>
  x == null ? "–" : x.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const n2 = (x: number | null | undefined) =>
  x == null ? "–" : x.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function RankingPage() {
  const me = await requirePlayer();
  const db = getDb() as AnyDb;
  const [rows, stats, pats] = await Promise.all([ranking(db), statsByPlayer(db), patentes(db)]);
  const patById = new Map(pats.map((x) => [x.id, x.patente]));
  const highlights = pickHighlights(
    rows.map((r) => {
      const s = stats.get(r.id);
      return {
        id: r.id,
        nickname: r.nickname,
        wins: r.wins,
        statMatches: s?.statMatches ?? 0,
        totals: s?.totals ?? { kills: 0, deaths: 0, assists: 0, damage: 0, headshotKills: 0, rounds: 0, mvps: 0, kd: null, adr: null, hsPct: null },
      };
    }),
  );

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">Ranking</h1>
        <p className="text-sm text-zinc-400">
          Nota pelo OpenSkill (μ − 3σ): sobe com vitórias e fica mais confiável
          a cada partida. Toque no nick para ver o perfil.
        </p>
      </div>
      {highlights.length > 0 && (
        <section aria-label="Destaques">
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {highlights.map((h) => (
              <li key={h.key}>
                <Link
                  href={`/jogadores/${h.playerId}`}
                  className="block rounded-lg border border-amber-700/50 bg-amber-500/5 px-3 py-2 hover:border-amber-500"
                >
                  <div className="text-xs uppercase tracking-wide text-amber-500">{h.label}</div>
                  <div className="truncate font-semibold">{h.nickname}</div>
                  <div className="text-sm tabular-nums text-zinc-400">{h.value}</div>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-zinc-500">
            K/D, ADR e HS% valem para quem tem {MIN_MATCHES_FOR_AVERAGES}+ partidas com stats do servidor.
          </p>
        </section>
      )}
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-800 px-4 py-8 text-center text-zinc-500">
          Ninguém jogou ainda. O ranking aparece depois da primeira partida
          encerrada.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-sm">
            <thead className="bg-zinc-900 text-left text-zinc-500">
              <tr>
                <th className="px-3 py-2 font-normal">#</th>
                <th className="px-3 py-2 font-normal">Jogador</th>
                <th className="px-3 py-2 text-right font-normal">Nota</th>
                <th className="px-3 py-2 text-right font-normal">Jogos</th>
                <th className="px-3 py-2 text-right font-normal">Vitórias</th>
                <th className="hidden px-3 py-2 text-right font-normal sm:table-cell">K/D</th>
                <th className="hidden px-3 py-2 text-right font-normal sm:table-cell">ADR</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const s = stats.get(r.id);
                return (
                  <tr
                    key={r.id}
                    className={`border-t border-zinc-800 ${r.id === me.id ? "bg-amber-500/10" : ""}`}
                  >
                    <td className="px-3 py-2 tabular-nums text-zinc-500">
                      {i + 1}
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        href={`/jogadores/${r.id}`}
                        className={`hover:underline ${r.id === me.id ? "font-semibold text-amber-400" : ""}`}
                      >
                        {r.nickname}
                      </Link>
                      {patById.get(r.id) && (
                        <div className="mt-0.5">
                          <PatenteBadge p={patById.get(r.id)!} />
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {r.rating.toFixed(1)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {r.played}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {r.wins}{" "}
                      <span className="text-zinc-500">
                        ({Math.round((r.wins / r.played) * 100)}%)
                      </span>
                    </td>
                    <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">
                      {n2(s?.totals.kd)}
                    </td>
                    <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">
                      {n1(s?.totals.adr)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
