/**
 * Card de stats do jogador (lobby, montar times, draft). Parte sem banco:
 * como ler a amostra e que cor cada métrica recebe.
 *
 * As cores não dizem se alguém é "bom" ou "ruim": só indicam o lado da
 * referência de cada métrica. HS% e o rating nunca ganham verde/vermelho.
 */
import type { Patente } from "./patentes";
import type { PlayerRoles } from "./cs-roles";
import { MIN_MATCHES_FOR_AVERAGES, type StatTotals } from "./stats";

export type PlayerCardData = {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  isTest: boolean;
  /** Rating final, o mesmo do perfil e do ranking (skill − desconto do comprometimento). */
  rating: number;
  /** null para jogador de teste (fica fora do ranking). */
  patente: Patente | null;
  roles: PlayerRoles;
  /** Partidas válidas: encerradas, com vencedor, fora de treino. */
  played: number;
  wins: number;
  /** Das partidas válidas, quantas tiveram stats do servidor (K/D, ADR, HS%). */
  statMatches: number;
  totals: StatTotals;
};

export type Sample = "none" | "small" | "ok";

/** Amostra das médias: mesma régua dos destaques do ranking (3+ partidas com stats). */
export function statSample(statMatches: number): Sample {
  if (statMatches <= 0) return "none";
  return statMatches < MIN_MATCHES_FOR_AVERAGES ? "small" : "ok";
}

export type Tone = "pos" | "neg" | "neutral" | "muted";

/**
 * Referências fixas e públicas (mostradas no próprio card):
 * - K/D: acima de 1,00 positivo, abaixo negativo, 1,00 neutro.
 * - ADR: 80+ positivo, abaixo de 65 negativo, entre os dois neutro.
 * - Vitórias: 55%+ positivo, abaixo de 45% negativo.
 * Com amostra pequena ou sem dado: cinza.
 */
export const REFS = { adrHigh: 80, adrLow: 65, winHigh: 55, winLow: 45 } as const;

export function kdTone(kd: number | null, sample: Sample): Tone {
  if (kd === null || sample !== "ok") return "muted";
  return kd > 1 ? "pos" : kd < 1 ? "neg" : "neutral";
}

export function adrTone(adr: number | null, sample: Sample): Tone {
  if (adr === null || sample !== "ok") return "muted";
  return adr >= REFS.adrHigh ? "pos" : adr < REFS.adrLow ? "neg" : "neutral";
}

export function winTone(winPct: number | null, played: number): Tone {
  if (winPct === null || played < MIN_MATCHES_FOR_AVERAGES) return "muted";
  return winPct >= REFS.winHigh ? "pos" : winPct < REFS.winLow ? "neg" : "neutral";
}

export function winPct(wins: number, played: number): number | null {
  return played ? Math.round((wins / played) * 100) : null;
}
