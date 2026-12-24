import { LoadingMark, Skeleton } from "@/components/skeleton";

/** Esqueleto do lobby: cabeçalho, ações e a lista de 10 vagas. */
export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="ambiente flex flex-col gap-6">
      <span className="sr-only">Carregando lobby…</span>
      <LoadingMark label="Abrindo o lobby" />
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-8 w-40" />
        </div>
        <Skeleton className="h-10 w-20 rounded-full" />
      </div>
      <Skeleton className="h-11 w-40" />
      <div className="stagger grid gap-2 sm:grid-cols-2">
        {Array.from({ length: 10 }, (_, i) => (
          <Skeleton key={i} className="h-11" />
        ))}
      </div>
    </div>
  );
}
