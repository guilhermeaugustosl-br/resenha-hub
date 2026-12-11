/**
 * Nível inicial (1 a 10) definido pelo admin, para os primeiros times não
 * saírem no escuro. Vira uma nota OpenSkill com incerteza menor que a padrão
 * (σ 6 em vez de 8,33): ainda se ajusta rápido com as partidas.
 */
export const LEVEL_SIGMA = 6;

export function levelToRating(level: number): { mu: number; sigma: number } {
  if (!Number.isInteger(level) || level < 1 || level > 10)
    throw new Error("Nível vai de 1 a 10.");
  return { mu: 15 + ((level - 1) * 20) / 9, sigma: LEVEL_SIGMA };
}

/** Nível aproximado de uma nota (para mostrar no admin). */
export function ratingToLevel(mu: number): number {
  return Math.min(10, Math.max(1, Math.round(((mu - 15) * 9) / 20 + 1)));
}
