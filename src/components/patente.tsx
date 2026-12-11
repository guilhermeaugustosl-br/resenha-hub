import { nomePatente, type Patente } from "@/lib/patentes";

/** Cores por patente (0 = Recruta … 7 = Brigadeiro, 8 = topo). */
const CORES = [
  "border-zinc-600 text-zinc-300",
  "border-stone-500 text-stone-300",
  "border-orange-700 text-orange-300",
  "border-slate-400 text-slate-200",
  "border-yellow-600 text-yellow-300",
  "border-teal-500 text-teal-300",
  "border-sky-500 text-sky-300",
  "border-violet-500 text-violet-300",
  "border-amber-400 bg-amber-500/15 text-amber-300",
];

/** Selo da patente (ou "Calibrando x/5"). */
export function PatenteBadge({
  p,
  mostrarPontos = false,
}: {
  p: Patente;
  mostrarPontos?: boolean;
}) {
  const cor =
    p.kind === "calibrando"
      ? "border-dashed border-zinc-700 text-zinc-500"
      : CORES[p.nivel];
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${cor}`}
      title={
        p.kind === "patente" && p.proxima !== null
          ? `${p.pontos} pontos · faltam ${p.proxima} para a próxima divisão`
          : undefined
      }
    >
      {nomePatente(p)}
      {mostrarPontos && p.kind === "patente" && (
        <span className="font-normal normal-case tabular-nums text-zinc-400">
          {p.pontos} pts
        </span>
      )}
    </span>
  );
}

/** "+21" verde ou "−8" vermelho. */
export function VariacaoPontos({ valor }: { valor: number }) {
  if (valor === 0) return <span className="tabular-nums text-zinc-500">±0</span>;
  return (
    <span
      className={`tabular-nums font-semibold ${valor > 0 ? "text-emerald-400" : "text-red-400"}`}
    >
      {valor > 0 ? `+${valor}` : `−${Math.abs(valor)}`}
    </span>
  );
}
