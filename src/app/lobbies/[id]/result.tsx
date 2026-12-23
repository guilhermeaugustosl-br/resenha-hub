import { finishMatch, saveMapScore } from "@/app/actions/lobbies";
import { SubmitButton } from "@/components/submit-button";
import { displayRating, toRp } from "@/lib/balance";
import { mapsWon, seriesWinner } from "@/lib/result";
import type { Format, Team } from "@/lib/veto";

export type ScoredMap = {
  order: number;
  name: string;
  scoreA: number | null;
  scoreB: number | null;
};
export type RatedPlayer = {
  playerId: string;
  nickname: string;
  team: Team;
  muBefore: number;
  sigmaBefore: number;
  muAfter: number | null;
  sigmaAfter: number | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  adr: string | null;
  /** RP fixo antes e depois (rp.ts), em unidades de rating. */
  rpBefore?: number;
  rpAfter?: number;
};

type Props = {
  lobbyId: string;
  format: Format;
  maps: ScoredMap[];
  teamName: Record<Team, string>;
  canEdit: boolean;
  finished: boolean;
  winner: Team | null;
  players: RatedPlayer[];
  meId: string;
  /** Treino: sem rating, então a tabela não mostra rating nem variação. */
  practice?: boolean;
};

export function Result(p: Props) {
  const won = mapsWon(p.maps);
  const preview = seriesWinner(p.format, p.maps);
  const hasStats = p.players.some((pl) => pl.kills !== null);
  const input =
    "min-h-10 w-14 shrink-0 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-center text-base tabular-nums";

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title text-lg">Resultado</h2>
        <span className="text-xl font-bold tabular-nums sm:text-2xl">
          {p.teamName.A} {won.A} x {won.B} {p.teamName.B}
        </span>
      </div>

      {p.finished && !p.winner && (
        <p className="rounded-xl border border-red-800 bg-red-950/40 px-4 py-3 text-sm text-red-300">
          Partida anulada pelo admin: não vale para RP, ranking, stats nem temporada.
        </p>
      )}
      {p.finished && p.winner && (
        <p className="rounded-xl border border-emerald-700 bg-emerald-500/10 px-4 py-3 font-semibold">
          Vitória do Time {p.teamName[p.winner]}!
          {p.practice && (
            <span className="block text-sm font-normal text-zinc-400">
              Treino: não mexeu em RP, ranking nem temporada.
            </span>
          )}
        </p>
      )}

      <ul className="flex flex-col gap-2">
        {p.maps.map((m) => (
          <li
            key={m.order}
            className="flex flex-col gap-2 rounded-lg border border-zinc-800 px-3 py-2 sm:flex-row sm:items-center sm:gap-3"
          >
            <span className="font-semibold sm:w-28">
              {m.order}. {m.name}
            </span>
            {p.canEdit ? (
              <form
                action={saveMapScore}
                className="flex flex-1 flex-wrap items-center gap-2"
              >
                <input type="hidden" name="id" value={p.lobbyId} />
                <input type="hidden" name="order" value={m.order} />
                {/* No celular: Time A [13] x [9] Time B numa linha, Salvar embaixo. */}
                <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:flex-1">
                  <label
                    className="min-w-0 flex-1 truncate text-right text-sm text-zinc-400"
                    htmlFor={`a-${m.order}`}
                  >
                    {p.teamName.A}
                  </label>
                  <input
                    id={`a-${m.order}`}
                    name="scoreA"
                    type="number"
                    min={0}
                    max={99}
                    inputMode="numeric"
                    defaultValue={m.scoreA ?? ""}
                    required
                    className={input}
                  />
                  <span className="text-zinc-400" aria-hidden>
                    x
                  </span>
                  <input
                    id={`b-${m.order}`}
                    name="scoreB"
                    type="number"
                    min={0}
                    max={99}
                    inputMode="numeric"
                    defaultValue={m.scoreB ?? ""}
                    required
                    className={input}
                  />
                  <label
                    className="min-w-0 flex-1 truncate text-sm text-zinc-400"
                    htmlFor={`b-${m.order}`}
                  >
                    {p.teamName.B}
                  </label>
                </div>
                <SubmitButton pending="Salvando…" className="min-h-10 w-full rounded-md border border-zinc-700 px-3 py-1.5 text-sm btn bg-zinc-900/40 hover:border-amber-500 hover:text-amber-300 sm:w-auto">
                  Salvar
                </SubmitButton>
              </form>
            ) : (
              <span className="tabular-nums text-zinc-300">
                {m.scoreA === null ? "sem placar" : `${m.scoreA} x ${m.scoreB}`}
              </span>
            )}
          </li>
        ))}
      </ul>

      {p.canEdit && (
        <form
          action={finishMatch}
          className="flex flex-wrap items-center gap-3"
        >
          <input type="hidden" name="id" value={p.lobbyId} />
          <SubmitButton pending="Encerrando…"
            disabled={!preview}
            className="rounded-md bg-amber-500 px-4 py-2 btn btn-glow text-zinc-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Encerrar partida
          </SubmitButton>
          <span className="text-sm text-zinc-400">
            {preview
              ? `Vencedor: Time ${p.teamName[preview]}. ${
                  p.practice
                    ? "É treino: o RP não muda."
                    : "Ao encerrar, o RP de todos é atualizado. Se faltarem as stats finais do servidor, ou o mapa terminou antes da hora (rendição, W.O.), conta só o resultado, sem o Rating no RP."
                }`
              : "Salve o placar dos mapas para definir o vencedor."}
          </span>
        </form>
      )}

      {p.finished && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-zinc-500">
              <tr>
                <th className="py-1 font-normal">Jogador</th>
                <th className="py-1 font-normal">Time</th>
                {hasStats && (
                  <th className="py-1 text-right font-normal">K/D/A</th>
                )}
                {hasStats && (
                  <th className="py-1 text-right font-normal">ADR</th>
                )}
                {!p.practice && (
                  <th className="py-1 text-right font-normal">RP</th>
                )}
                {!p.practice && (
                  <th className="py-1 text-right font-normal">Variação</th>
                )}
              </tr>
            </thead>
            <tbody>
              {[...p.players]
                .sort((a, b) =>
                  a.team === b.team
                    ? a.nickname.localeCompare(b.nickname)
                    : a.team === p.winner
                      ? -1
                      : 1,
                )
                .map((pl) => {
                  const before = pl.rpBefore ?? displayRating(pl.muBefore, pl.sigmaBefore);
                  const after =
                    pl.rpAfter ??
                    (pl.muAfter === null || pl.sigmaAfter === null
                      ? before
                      : displayRating(pl.muAfter, pl.sigmaAfter));
                  const delta = toRp(after) - toRp(before);
                  return (
                    <tr key={pl.playerId} className="border-t border-zinc-800">
                      <td
                        className={`py-1.5 ${pl.playerId === p.meId ? "font-semibold text-amber-400" : ""}`}
                      >
                        {pl.nickname}
                      </td>
                      <td className="py-1.5 text-zinc-400">
                        {p.teamName[pl.team]}
                      </td>
                      {hasStats && (
                        <td className="py-1.5 text-right tabular-nums">
                          {pl.kills === null
                            ? "—"
                            : `${pl.kills}/${pl.deaths}/${pl.assists}`}
                        </td>
                      )}
                      {hasStats && (
                        <td className="py-1.5 text-right tabular-nums">
                          {pl.adr ?? "—"}
                        </td>
                      )}
                      {!p.practice && (
                        <td className="py-1.5 text-right tabular-nums">
                          {toRp(after)}
                        </td>
                      )}
                      {!p.practice && (
                        <td
                          className={`py-1.5 text-right tabular-nums ${delta >= 0 ? "text-emerald-400" : "text-red-400"}`}
                        >
                          {delta >= 0 ? "+" : ""}
                          {delta}
                        </td>
                      )}
                    </tr>
                  );
                })}
            </tbody>
          </table>
          {!p.practice && (
            <p className="mt-2 text-xs text-zinc-500">
              Vitória vale +30 RP e derrota −25, ajustados pelo Rating da partida: vitória de +10 a +50, derrota
              de −35 a −15.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
