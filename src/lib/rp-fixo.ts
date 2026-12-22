/** Regras do RP fixo por partida (sem banco; a conta do histórico fica em rp.ts). */
import { RP_BASE, RP_POR_RATING } from "./balance";

export const RP_FIXO = {
  vitoria: 30,
  derrota: -25,
  /** Quanto o desempenho mexe para cima ou para baixo. */
  ajusteVitoria: 20,
  ajusteDerrota: 10,
  /** Rating que leva o ajuste máximo (para cima) e o mínimo (para baixo). */
  ratingMax: 1.5,
  ratingMin: 0.5,
} as const;

/**
 * RP de uma partida. Sem Rating que conte (sem stats, poucos rounds, rendição,
 * W.O.), vale o fixo. Entre ratingMin e ratingMax o ajuste é proporcional.
 */
export function rpDelta(won: boolean, rating: number | null): number {
  const f = RP_FIXO;
  const meio = (f.ratingMax + f.ratingMin) / 2;
  const t = rating === null ? 0 : Math.max(-1, Math.min(1, (rating - meio) / (f.ratingMax - meio)));
  return Math.round(won ? f.vitoria + f.ajusteVitoria * t : f.derrota + f.ajusteDerrota * t);
}

/** RP em unidades de "rating" (toRp(x) devolve o RP), para reaproveitar as telas. */
export function rpAsRating(rp: number): number {
  return (rp - RP_BASE) / RP_POR_RATING;
}
