import Link from "next/link";
import {
  COMMITMENT,
  commitmentColor,
  commitmentLabel,
  matchesToRecover,
  ratingPenalty,
} from "@/lib/commitment";

const n1 = (x: number) => x.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function barColor(score: number) {
  if (score >= 100) return "bg-emerald-500";
  if (score >= 80) return "bg-amber-400";
  if (score >= 50) return "bg-orange-500";
  return "bg-red-500";
}

/** Cartão do Nível de Comprometimento (perfil público e Meu perfil). */
export function CommitmentCard({
  score,
  faltas,
  own,
  children,
}: {
  score: number;
  faltas: number;
  own: boolean;
  children?: React.ReactNode;
}) {
  const desconto = ratingPenalty(score);
  const faltam = matchesToRecover(score);
  return (
    <section className="surface p-4">
      <h2 className="section-title mb-2">Nível de Comprometimento</h2>
      <div className="flex items-baseline gap-2">
        <span className={`font-display text-3xl font-bold tabular-nums ${commitmentColor(score)}`}>{score}</span>
        <span className="text-sm text-zinc-500">/ {COMMITMENT.max}</span>
        <span className={`ml-auto text-sm font-semibold ${commitmentColor(score)}`}>{commitmentLabel(score)}</span>
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-800"
        role="meter"
        aria-label="Nível de Comprometimento"
        aria-valuemin={0}
        aria-valuemax={COMMITMENT.max}
        aria-valuenow={score}
      >
        <div className={`h-full ${barColor(score)}`} style={{ width: `${score}%` }} />
      </div>
      <p className="mt-2 text-sm text-zinc-400">
        {score >= COMMITMENT.max ? (
          own ? (
            "Nenhuma falta pendente. Valeu por colar sempre!"
          ) : (
            "Nenhuma falta pendente."
          )
        ) : (
          <>
            {faltas} {faltas === 1 ? "falta" : "faltas"} · −{n1(desconto)} no Rating. Volta a {COMMITMENT.max} em{" "}
            {faltam} {faltam === 1 ? "partida jogada" : "partidas jogadas"} até o fim.
          </>
        )}
      </p>
      {children}
      <p className="mt-2 text-xs text-zinc-500">
        Não confirmar presença no check-in: −{COMMITMENT.noShow}. Abandonar a partida: −{COMMITMENT.abandon}. Cada
        partida valendo jogada até o fim: +{COMMITMENT.recoverPerMatch}.{" "}
        <Link href="/ajuda#comprometimento" className="underline hover:text-zinc-300">
          Como funciona
        </Link>
      </p>
    </section>
  );
}
