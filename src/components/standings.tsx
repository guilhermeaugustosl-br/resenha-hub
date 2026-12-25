import { Empty, MY_ROW, TableBox } from "@/components/data";
import type { StandingRow } from "@/lib/seasons-db";
import { toRp } from "@/lib/balance";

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
        <Empty>
          Ninguém chegou a {min} partidas ainda. A classificação aparece quando alguém completar o mínimo.
        </Empty>
      ) : (
        <TableBox>
          <table className="tabela">
            <thead>
              <tr>
                <th className="w-px text-left">Pos.</th>
                <th className="text-left">Jogador</th>
                <th>Jogos</th>
                <th>Vitórias</th>
                <th>RP</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((r) => {
                const mine = r.playerId === meId;
                return (
                  <tr key={r.playerId} className={mine ? MY_ROW : ""}>
                    <td className="text-left font-display text-lg font-bold text-zinc-100">{r.position}º</td>
                    <td className={`w-full max-w-0 truncate text-left font-medium ${mine ? "text-amber-300" : ""}`}>
                      {r.nickname}
                    </td>
                    <td>{r.played}</td>
                    <td>
                      {r.wins}{" "}
                      <span className="text-meta text-zinc-400">{Math.round((r.wins / r.played) * 100)}%</span>
                    </td>
                    <td className="font-display text-lg font-bold text-amber-300">{toRp(r.rating)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableBox>
      )}
      {rest.length > 0 && (
        <p className="text-sm text-zinc-300">
          Ainda sem {min} partidas:{" "}
          {rest
            .map((r) => `${r.nickname} (${r.played})`)
            .join(", ")}
        </p>
      )}
    </div>
  );
}
