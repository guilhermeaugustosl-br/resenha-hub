import { LogoMark } from "@/components/logo";
import { LoadingSignal } from "@/components/route-progress";

/** Blocos com brilho dourado passando enquanto a página carrega (melhor que tela parada no 4G). */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`shimmer rounded-lg ${className}`} />;
}

/** Mira girando + "Carregando..." no topo da tela de carregamento. */
export function LoadingMark({ label = "Carregando" }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 text-amber-500">
      <LoadingSignal />
      <span className="relative grid size-9 place-items-center">
        <LogoMark className="size-9" cup={false} />
        <span aria-hidden className="scope-spin absolute inset-0 rounded-full border-2 border-transparent border-t-amber-300" />
      </span>
      <span className="eyebrow loading-dots text-zinc-400">{label}</span>
    </div>
  );
}

export function PageSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-6">
      <span className="sr-only">Carregando…</span>
      <LoadingMark />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-56" />
      </div>
      <div className="stagger flex flex-col gap-2">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}
