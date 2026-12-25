import { MoreLink } from "@/components/data";
import {
  COMMITMENT,
  commitmentColor,
  commitmentLabel,
  matchesToRecover,
  ratingPenalty,
} from "@/lib/commitment";
import { rpDiff } from "@/lib/balance";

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
    <section className="flex min-w-0 flex-col gap-3">
      <h2 className="section-title text-xl">Nível de Comprometimento</h2>
      <div className="painel p-4">
      <div className="flex items-baseline gap-2">
        <span className={`font-display text-3xl font-bold tabular-nums ${commitmentColor(score)}`}>{score}</span>
        <span className="text-sm text-zinc-300">/ {COMMITMENT.max}</span>
        <span className={`ml-auto text-sm font-semibold ${commitmentColor(score)}`}>{commitmentLabel(score)}</span>
      </div>
      <div
        className="mt-2 h-2 -skew-x-[24deg] overflow-hidden bg-zinc-700"
        role="meter"
        aria-label="Nível de Comprometimento"
        aria-valuemin={0}
        aria-valuemax={COMMITMENT.max}
        aria-valuenow={score}
      >
        <div className={`h-full bg-current ${commitmentColor(score)}`} style={{ width: `${score}%` }} />
      </div>
      <p className="mt-3 text-sm text-zinc-300">
        {score >= COMMITMENT.max ? (
          own ? (
            "Nenhuma falta pendente. Valeu por colar sempre!"
          ) : (
            "Nenhuma falta pendente."
          )
        ) : (
          <>
            {faltas} {faltas === 1 ? "falta" : "faltas"} · −{rpDiff(desconto)} RP. Volta a {COMMITMENT.max} em{" "}
            {faltam} {faltam === 1 ? "partida jogada" : "partidas jogadas"} até o fim.
          </>
        )}
      </p>
      {children}
      <p className="mt-3 text-meta text-zinc-400">
        Não confirmar presença no check-in: −{COMMITMENT.noShow}. Abandonar a partida: −{COMMITMENT.abandon}. Cada
        partida valendo jogada até o fim: +{COMMITMENT.recoverPerMatch}.
      </p>
      <MoreLink href="/ajuda#comprometimento" className="-mb-2">Como funciona</MoreLink>
      </div>
    </section>
  );
}
