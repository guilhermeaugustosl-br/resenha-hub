/** Selo de partida de treino: não conta para rating, ranking, temporada nem comprometimento. */
export function PracticeBadge({ className = "" }: { className?: string }) {
  return (
    <span
      title="Treino: não conta para rating, ranking, temporada, conquistas nem comprometimento"
      className={`rounded-full bg-sky-500/15 px-2 py-0.5 text-xs font-semibold text-sky-300 ${className}`}
    >
      Treino
    </span>
  );
}
