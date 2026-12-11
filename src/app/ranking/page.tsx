import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { ranking } from "@/lib/ranking-db";

export const metadata = { title: "Ranking · RESENHA HUB" };

export default async function RankingPage() {
  const me = await requirePlayer();
  const rows = await ranking(getDb() as AnyDb);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">Ranking</h1>
        <p className="text-sm text-zinc-400">
          Nota pelo OpenSkill (μ − 3σ): sobe com vitórias e fica mais confiável
          a cada partida.
        </p>
      </div>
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
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr
                  key={r.id}
                  className={`border-t border-zinc-800 ${r.id === me.id ? "bg-amber-500/10" : ""}`}
                >
                  <td className="px-3 py-2 tabular-nums text-zinc-500">
                    {i + 1}
                  </td>
                  <td
                    className={`px-3 py-2 ${r.id === me.id ? "font-semibold text-amber-400" : ""}`}
                  >
                    {r.nickname}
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
