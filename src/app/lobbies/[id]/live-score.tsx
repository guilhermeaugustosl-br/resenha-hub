/**
 * Placar ao vivo vindo do servidor (MatchZy manda a cada round). A página
 * recarrega sozinha quando ele muda (LiveRefresh escuta a tabela matches).
 */
export function LiveScore({
  mapOrder,
  mapCount,
  mapName,
  round,
  scoreA,
  scoreB,
  teamName,
}: {
  mapOrder: number;
  mapCount: number;
  mapName: string;
  round: number | null;
  scoreA: number;
  scoreB: number;
  teamName: { A: string; B: string };
}) {
  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-2 rounded-xl border border-emerald-700/60 bg-emerald-500/5 p-4"
    >
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-400">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
        </span>
        Ao vivo no servidor
        <span className="font-normal normal-case tracking-normal text-zinc-400">
          {mapCount > 1 ? `Mapa ${mapOrder} de ${mapCount} · ` : ""}
          {mapName}
          {round ? ` · round ${round}` : ""}
        </span>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <span className="truncate text-right font-semibold text-zinc-200">
          Time {teamName.A}
        </span>
        <span className="font-mono text-3xl font-bold tabular-nums text-zinc-50">
          {scoreA} <span className="text-zinc-500">x</span> {scoreB}
        </span>
        <span className="truncate font-semibold text-zinc-200">
          Time {teamName.B}
        </span>
      </div>
    </section>
  );
}
