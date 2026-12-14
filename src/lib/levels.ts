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

/**
 * Nível de quem entra sem o admin escolher. Decisão de 14/12 (RH-BL-4): igual
 * ao nível 1 que a galera recebeu, para estreante não nascer acima de quem já
 * joga (antes nascia com o padrão do OpenSkill, μ 25 / σ 8,33).
 */
export const DEFAULT_LEVEL = 1;

/**
 * Rating de todo jogador novo (cadastro pelo convite grava explícito). O padrão
 * da coluna players.rating_* ainda é 25 / 8,33: trocar numa migração depois do
 * PR 48, que já usa a 0016.
 */
export const DEFAULT_RATING = levelToRating(DEFAULT_LEVEL);
