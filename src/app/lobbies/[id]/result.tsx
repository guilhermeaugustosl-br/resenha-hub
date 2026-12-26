import { Delta, MY_ROW, TableBox } from "@/components/data";
import { finishMatch, saveMapScore } from "@/app/actions/lobbies";
import { SubmitButton } from "@/components/submit-button";
import { Alert, buttonClass } from "@/components/ui";
import { displayRating, toRp } from "@/lib/balance";
import { mapsWon, seriesWinner } from "@/lib/result";
import type { Format, Team } from "@/lib/veto";
import { ConfirmButton } from "./confirm-button";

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
    "min-h-11 w-20 sm:w-16 shrink-0 rounded-controle border border-linha-campo bg-zinc-950 px-2 text-center text-base text-zinc-100 tabular-nums focus:border-amber-500";

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title text-xl">Resultado</h2>
        <span className="min-w-0 font-display text-xl leading-tight font-bold wrap-anywhere text-zinc-100 tabular-nums sm:text-2xl">
          {p.teamName.A} {won.A} x {won.B} {p.teamName.B}
        </span>
      </div>

      {p.finished && !p.winner && (
        <Alert kind="info">Partida anulada pelo admin: não vale para RP, ranking, stats nem temporada.</Alert>
      )}
      {p.finished && p.winner && (
        <p className="painel px-4 py-3 text-base font-semibold text-zinc-100">
          Vitória do Time {p.teamName[p.winner]}!
          {p.practice && (
            <span className="block text-sm font-normal text-zinc-300">
              Treino: não mexeu em RP, ranking nem temporada.
            </span>
          )}
        </p>
      )}

      <ul className="flex flex-col gap-2">
        {p.maps.map((m) => (
          <li
            key={m.order}
            className="painel flex min-h-14 flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center"
          >
            <span className="font-display text-lg leading-tight font-bold text-zinc-100 uppercase sm:w-32">
              {m.order}. {m.name}
            </span>
            {p.canEdit ? (
              <form
                action={saveMapScore}
                className="flex flex-1 flex-wrap items-center gap-2"
              >
                <input type="hidden" name="id" value={p.lobbyId} />
                <input type="hidden" name="order" value={m.order} />
                {/* No celular o nome do time fica em cima do placar dele, e o Salvar embaixo. */}
                <div className="flex w-full min-w-0 items-end gap-3 sm:w-auto sm:flex-1 sm:items-center">
                  <div className="flex min-w-0 flex-1 flex-col items-center gap-1 sm:flex-row sm:gap-2 sm:justify-end">
                    <label
                      className="max-w-full min-w-0 text-center text-sm leading-tight wrap-anywhere text-zinc-300 sm:text-right"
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
                  </div>
                  <span className="pb-2.5 text-zinc-300 sm:pb-0" aria-hidden>
                    x
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col items-center gap-1 sm:flex-row sm:gap-2 sm:flex-row-reverse sm:justify-end">
                    <label
                      className="max-w-full min-w-0 text-center text-sm leading-tight wrap-anywhere text-zinc-300 sm:text-left"
                      htmlFor={`b-${m.order}`}
                    >
                      {p.teamName.B}
                    </label>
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
                  </div>
                </div>
                <SubmitButton pending="Salvando…" className={`w-full sm:w-auto ${buttonClass("secundario")}`}>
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
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-4">
          <ConfirmButton
            action={finishMatch}
            fields={{ id: p.lobbyId }}
            title="Encerrar a partida?"
            text={
              preview && (
                <>
                  <ul className="flex flex-col gap-1 text-base text-zinc-100 tabular-nums">
                    {p.maps
                      .filter((m) => m.scoreA !== null)
                      .map((m) => (
                        <li key={m.order} className="wrap-anywhere">
                          <span className="text-zinc-300">{m.name}:</span> {p.teamName.A} {m.scoreA} x {m.scoreB} {p.teamName.B}
                        </li>
                      ))}
                  </ul>
                  <p>
                    Time {p.teamName[preview]} vence.{" "}
                    {p.practice ? "Por ser treino, ninguém ganha nem perde RP." : "O RP de todos muda na hora."} Depois, só um admin corrige o placar.
                  </p>
                </>
              )
            }
            yes="Sim, encerrar"
            yesVariant="principal"
            pending="Encerrando…"
            no="Voltar"
            disabled={!preview}
            className={`shrink-0 ${buttonClass()}`}
          >
            Encerrar partida
          </ConfirmButton>
          <span className="text-sm text-zinc-300">
            {preview
              ? `Vencedor: Time ${p.teamName[preview]}. ${
                  p.practice
                    ? "É treino: o RP não muda."
                    : "Ao encerrar, o RP de todos é atualizado. Se faltarem as stats finais do servidor, ou o mapa terminou antes da hora (rendição, W.O.), conta só o resultado, sem o Rating no RP."
                }`
              : "Salve o placar dos mapas para definir o vencedor."}
          </span>
        </div>
      )}

      {p.finished && (
        <div>
          <TableBox>
            <table className="tabela">
              <thead>
                <tr>
                  <th className="text-left">Jogador</th>
                  <th className="text-left">Time</th>
                  {hasStats && <th>K/D/A</th>}
                  {hasStats && <th>ADR</th>}
                  {!p.practice && <th>RP</th>}
                  {!p.practice && <th>Variação</th>}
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
                      <tr key={pl.playerId} className={pl.playerId === p.meId ? MY_ROW : ""}>
                        <td
                          className={`text-left font-medium ${pl.playerId === p.meId ? "text-amber-300" : ""}`}
                        >
                          {pl.nickname}
                        </td>
                        <td className="text-left text-zinc-300">
                          {p.teamName[pl.team]}
                        </td>
                        {hasStats && (
                          <td>
                            {pl.kills === null
                              ? "—"
                              : `${pl.kills}/${pl.deaths}/${pl.assists}`}
                          </td>
                        )}
                        {hasStats && <td>{pl.adr ?? "—"}</td>}
                        {!p.practice && <td>{toRp(after)}</td>}
                        {!p.practice && <td><Delta value={delta} /></td>}
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </TableBox>
          {!p.practice && (
            <p className="mt-2 text-meta text-zinc-400">
              Vitória vale +30 RP e derrota −25, ajustados pelo Rating da partida: vitória de +10 a +50, derrota
              de −35 a −15.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
