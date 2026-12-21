import type { StandingRow } from "@/lib/seasons-db";
import { toRp } from "@/lib/balance";

const medal = ["🥇", "🥈", "🥉"];

/** Tabela de classificação de uma temporada. */
export function Standings({
  rows,
  meId,
  min,
}: {
  rows: StandingRow[];
  meId: string;
  min: number;
}) {
  const ranked = rows.filter((r) => r.position !== null);
  const rest = rows.filter((r) => r.position === null);
  return (
    <div className="flex flex-col gap-3">
      {ranked.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-800 px-4 py-6 text-center text-sm text-zinc-500">
          Ninguém chegou a {min} partidas ainda. A classificação aparece quando
          alguém completar o mínimo.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-sm">
            <thead className="bg-zinc-900 text-left text-zinc-500">
              <tr>
                <th className="px-3 py-2 font-normal">#</th>
                <th className="px-3 py-2 font-normal">Jogador</th>
                <th className="px-3 py-2 text-right font-normal">RP</th>
                <th className="px-3 py-2 text-right font-normal">Jogos</th>
                <th className="px-3 py-2 text-right font-normal">Vitórias</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((r) => {
                const mine = r.playerId === meId;
                return (
                  <tr
                    key={r.playerId}
                    className={`border-t border-zinc-800 ${mine ? "bg-amber-500/10" : ""}`}
                  >
                    <td className="px-3 py-2 tabular-nums text-zinc-500">
                      {r.position! <= 3 ? medal[r.position! - 1] : r.position}
                    </td>
                    <td
                      className={`px-3 py-2 ${mine ? "font-semibold text-amber-400" : ""}`}
                    >
                      {r.nickname}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {toRp(r.rating)}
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
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {rest.length > 0 && (
        <p className="text-sm text-zinc-500">
          Ainda sem {min} partidas:{" "}
          {rest
            .map((r) => `${r.nickname} (${r.played})`)
            .join(", ")}
        </p>
      )}
    </div>
  );
}
