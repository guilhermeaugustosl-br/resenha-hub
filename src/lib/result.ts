/** Etapa 5: placar e atualização das notas (OpenSkill + ajuste pequeno pelo Impacto). */
import { rate, rating } from "openskill";
import type { Skill } from "./balance";
import type { Format, Team } from "./veto";

export type MapScore = {
  order: number;
  scoreA: number | null;
  scoreB: number | null;
};

/** Placar de um mapa: inteiros de 0 a 99 e sem empate (o servidor joga prorrogação). */
export function validScore(a: number, b: number): string | null {
  if (
    !Number.isInteger(a) ||
    !Number.isInteger(b) ||
    a < 0 ||
    b < 0 ||
    a > 99 ||
    b > 99
  )
    return "Placar inválido.";
  if (a === b) return "Mapa não termina empatado.";
  return null;
}

/** Quem venceu a série, ou null se ainda falta placar. MD3 acaba em 2 a 0 sem o terceiro mapa. */
export function seriesWinner(format: Format, maps: MapScore[]): Team | null {
  const need = format === "bo1" ? 1 : 2;
  let a = 0;
  let b = 0;
  for (const m of [...maps].sort((x, y) => x.order - y.order)) {
    if (m.scoreA === null || m.scoreB === null) break;
    if (m.scoreA > m.scoreB) a++;
    else if (m.scoreB > m.scoreA) b++;
    if (a >= need) return "A";
    if (b >= need) return "B";
  }
  return null;
}

/**
 * Quem venceu a série a partir do vencedor de cada mapa, na ordem (nulo = mapa
 * sem resultado ainda). Serve quando o vencedor do mapa vem do servidor e pode
 * não ser quem tem mais rounds (W.O. ou encerramento pelo admin).
 */
export function seriesWinnerOf(format: Format, winners: (Team | null)[]): Team | null {
  const need = format === "bo1" ? 1 : 2;
  let a = 0;
  let b = 0;
  for (const w of winners) {
    if (w === null) break;
    if (w === "A") a++;
    else b++;
    if (a >= need) return "A";
    if (b >= need) return "B";
  }
  return null;
}

/** Mapas ganhos por cada time (para mostrar "2 x 1"). */
export function mapsWon(maps: MapScore[]): { A: number; B: number } {
  let A = 0;
  let B = 0;
  for (const m of maps) {
    if (m.scoreA === null || m.scoreB === null) continue;
    if (m.scoreA > m.scoreB) A++;
    else if (m.scoreB > m.scoreA) B++;
  }
  return { A, B };
}

/** Quanto o Impacto mexe no ganho/perda: cada 0,10 de Impacto acima de 1,00 vale 2,5%. */
export const PERF_WEIGHT = 0.25;
/** Limite do ajuste (RH-BL-45, decisão do Gui em 21/12: variação baixa, a vitória manda). */
export const PERF_MAX = 0.15;

/**
 * Fator de desempenho a partir do Impacto da partida (1,00 = média). Sem stats
 * vale 1 (como antes). Fica entre 0,85 e 1,15.
 */
export function performanceFactor(impact: number | null | undefined): number {
  if (impact === null || impact === undefined || !Number.isFinite(impact)) return 1;
  const f = 1 + PERF_WEIGHT * (impact - 1);
  return Math.round(Math.min(1 + PERF_MAX, Math.max(1 - PERF_MAX, f)) * 100) / 100;
}

/**
 * Novas notas depois da partida. Vitória/derrota (OpenSkill) é a base; o
 * fator de cada jogador (performanceFactor) só aumenta ou diminui a variação
 * do μ: quem venceu ganha × fator, quem perdeu perde × (2 − fator), ou seja,
 * quem jogou bem perde menos. O σ não muda. Sem fator = 1 (igual a antes).
 */
export function rateMatch(
  teamA: Skill[],
  teamB: Skill[],
  winner: Team,
  factors?: ReadonlyMap<string, number | null>,
): Map<string, { mu: number; sigma: number }> {
  const toTeam = (t: Skill[]) =>
    t.map((p) => rating({ mu: p.mu, sigma: p.sigma }));
  const [newA, newB] = rate([toTeam(teamA), toTeam(teamB)], {
    rank: winner === "A" ? [1, 2] : [2, 1],
  });
  const out = new Map<string, { mu: number; sigma: number }>();
  const put = (p: Skill, n: { mu: number; sigma: number }, won: boolean) => {
    const f = factors?.get(p.id) ?? 1;
    const mult = won ? f : 2 - f;
    out.set(p.id, { mu: p.mu + (n.mu - p.mu) * mult, sigma: n.sigma });
  };
  teamA.forEach((p, i) => put(p, newA[i], winner === "A"));
  teamB.forEach((p, i) => put(p, newB[i], winner === "B"));
  return out;
}
