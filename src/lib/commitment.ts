/**
 * Nível de Comprometimento: no lugar de advertência e suspensão.
 *
 * - Todo mundo começa com 100.
 * - Não confirmar presença no check-in (no-show): −10. Abandonar a partida: −20.
 * - Cada partida valendo que a pessoa joga até o fim devolve +5 (no máximo 100).
 * - O Rating mostrado no ranking, no perfil e nas patentes é o Rating de skill
 *   menos 0,1 por ponto de comprometimento perdido (no-show = −1,0; abandono = −2,0).
 * - O balanceamento dos times usa só o skill (OpenSkill puro), para os times
 *   continuarem equilibrados.
 * - Treino não tira nem devolve pontos. Falta anulada por organizador não conta.
 *
 * Regras sem banco, testáveis isoladamente. A leitura do banco fica em commitment-db.ts.
 */

export const COMMITMENT = {
  max: 100,
  noShow: 10,
  abandon: 20,
  recoverPerMatch: 5,
  /** Rating perdido por ponto de comprometimento abaixo de 100. */
  ratingPerPoint: 0.1,
} as const;

export type CommitmentEvent = { at: Date; kind: "no_show" | "abandon" | "match" };

/** Pontos perdidos por tipo de falta. */
export function lossOf(kind: "no_show" | "abandon"): number {
  return kind === "abandon" ? COMMITMENT.abandon : COMMITMENT.noShow;
}

/**
 * Repassa a história da pessoa em ordem: falta tira, partida jogada devolve.
 * Partida jogada antes da falta não devolve nada (não dá para "guardar crédito").
 */
export function commitmentScore(events: CommitmentEvent[]): number {
  const sorted = [...events].sort(
    (a, b) => a.at.getTime() - b.at.getTime() || (a.kind === "match" ? 1 : 0) - (b.kind === "match" ? 1 : 0),
  );
  let score: number = COMMITMENT.max;
  for (const e of sorted) {
    if (e.kind === "match") score = Math.min(COMMITMENT.max, score + COMMITMENT.recoverPerMatch);
    else score = Math.max(0, score - lossOf(e.kind));
  }
  return score;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Quanto o comprometimento tira do Rating (0 com 100 de comprometimento). */
export function ratingPenalty(score: number): number {
  const s = Math.min(COMMITMENT.max, Math.max(0, score));
  return round2((COMMITMENT.max - s) * COMMITMENT.ratingPerPoint);
}

/** Rating final = skill − desconto do comprometimento. */
export function finalRating(skillRating: number, score: number): number {
  return round2(skillRating - ratingPenalty(score));
}

/** Partidas que faltam para voltar a 100. */
export function matchesToRecover(score: number): number {
  return Math.ceil((COMMITMENT.max - Math.min(COMMITMENT.max, score)) / COMMITMENT.recoverPerMatch);
}

export function commitmentLabel(score: number): string {
  if (score >= 100) return "Exemplar";
  if (score >= 80) return "Bom";
  if (score >= 50) return "Regular";
  return "Baixo";
}

/** Classe de cor do número (mesma paleta do resto do site). */
export function commitmentColor(score: number): string {
  if (score >= 100) return "text-emerald-400";
  if (score >= 80) return "text-amber-300";
  if (score >= 50) return "text-orange-400";
  return "text-red-400";
}
