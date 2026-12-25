import { Badge } from "@/components/ui";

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
      className="painel flex flex-col items-center gap-3 p-4 text-center sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-zinc-300">
        <Badge tone="ouro">
          <span aria-hidden className="mr-2 inline-block size-2 animate-pulse rounded-full bg-current align-middle motion-reduce:animate-none" />
          Ao vivo no servidor
        </Badge>
        <span>
          {mapCount > 1 ? `Mapa ${mapOrder} de ${mapCount}, ` : ""}
          {mapName}
          {round ? `, round ${round}` : ""}
        </span>
      </div>
      <div className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 font-display font-bold text-zinc-100 sm:gap-6">
        <span className="text-right text-base leading-tight wrap-break-word uppercase sm:text-xl">
          Time {teamName.A}
        </span>
        <span className="text-4xl leading-none whitespace-nowrap tabular-nums">
          <span key={`a${scoreA}`} className="chega inline-block">{scoreA}</span>
          <span className="mx-[0.2em] text-zinc-400">:</span>
          <span key={`b${scoreB}`} className="chega inline-block">{scoreB}</span>
        </span>
        <span className="text-left text-base leading-tight wrap-break-word uppercase sm:text-xl">
          Time {teamName.B}
        </span>
      </div>
    </section>
  );
}
