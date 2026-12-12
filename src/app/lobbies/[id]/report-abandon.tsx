import { reportAbandon } from "@/app/actions/discipline";

/** Organizador registra quem abandonou a partida (segue a escada de punições). */
export function ReportAbandon({
  lobbyId,
  players,
  meId,
  reported,
}: {
  lobbyId: string;
  players: { playerId: string; nickname: string }[];
  meId: string;
  /** Quem já tem abandono registrado neste lobby. */
  reported: string[];
}) {
  const options = players.filter((p) => p.playerId !== meId && !reported.includes(p.playerId));
  return (
    <details className="rounded-xl border border-zinc-800 px-4 py-3 text-sm">
      <summary className="cursor-pointer text-zinc-400 hover:text-zinc-200">Alguém abandonou a partida?</summary>
      {reported.length > 0 && (
        <p className="mt-2 text-xs text-zinc-500">
          Já registrado: {players.filter((p) => reported.includes(p.playerId)).map((p) => p.nickname).join(", ")}.
        </p>
      )}
      {options.length > 0 && (
        <form action={reportAbandon} className="mt-3 flex flex-wrap items-end gap-3">
          <input type="hidden" name="id" value={lobbyId} />
          <label className="flex flex-col gap-1">
            <span className="text-xs text-zinc-400">Jogador</span>
            <select name="playerId" required className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5">
              {options.map((p) => (
                <option key={p.playerId} value={p.playerId}>
                  {p.nickname}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-40 flex-1 flex-col gap-1">
            <span className="text-xs text-zinc-400">Observação (opcional)</span>
            <input
              name="note"
              maxLength={300}
              placeholder="Saiu no 2º mapa e não voltou"
              className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5"
            />
          </label>
          <button className="rounded-md border border-red-800 px-3 py-1.5 font-semibold text-red-300 hover:bg-red-500/10">
            Registrar abandono
          </button>
        </form>
      )}
      <p className="mt-2 text-xs text-zinc-500">
        Tira 20 pontos do Nível de Comprometimento (desconta no Rating). Dá para anular em Comprometimento.
      </p>
    </details>
  );
}
