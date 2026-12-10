/** Etapa 5: placar e atualização das notas (OpenSkill, só vitória/derrota). */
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

/** Novas notas depois da partida. */
export function rateMatch(
  teamA: Skill[],
  teamB: Skill[],
  winner: Team,
): Map<string, { mu: number; sigma: number }> {
  const toTeam = (t: Skill[]) =>
    t.map((p) => rating({ mu: p.mu, sigma: p.sigma }));
  const [newA, newB] = rate([toTeam(teamA), toTeam(teamB)], {
    rank: winner === "A" ? [1, 2] : [2, 1],
  });
  const out = new Map<string, { mu: number; sigma: number }>();
  teamA.forEach((p, i) =>
    out.set(p.id, { mu: newA[i].mu, sigma: newA[i].sigma }),
  );
  teamB.forEach((p, i) =>
    out.set(p.id, { mu: newB[i].mu, sigma: newB[i].sigma }),
  );
  return out;
}
