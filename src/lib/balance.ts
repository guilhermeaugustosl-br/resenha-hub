/**
 * Balanceamento 5x5: testa todas as divisões possíveis dos 10 jogadores
 * (126, fixando o primeiro no time A para não contar espelhos) e fica com a
 * que deixa a chance de vitória mais perto de 50%, segundo o OpenSkill.
 */
import { predictWin, rating } from "openskill";

export type Skill = { id: string; mu: number; sigma: number };
export type Split = { teamA: string[]; teamB: string[]; winA: number };

/** Nota mostrada ao jogador: estimativa conservadora (μ − 3σ). */
export function displayRating(mu: number, sigma: number): number {
  return Math.round((mu - 3 * sigma) * 100) / 100;
}

/**
 * RP (Resenha Points): o rating mostrado em escala maior, sem negativo.
 * RP = 1000 + 50 × (μ − 3σ). Só muda a forma de mostrar; o cálculo é o mesmo.
 * Decisão do Gui em 21/12 (RH-BL-45). Patentes continuam com a conta própria.
 */
export const RP_BASE = 1000;
export const RP_POR_RATING = 50;

export function toRp(rating: number): number {
  return Math.round(RP_BASE + RP_POR_RATING * rating);
}

/** Diferença de rating em RP (desconto, variação sem os dois lados). */
export function rpDiff(delta: number): number {
  return Math.round(RP_POR_RATING * delta);
}

/** Chance (0 a 1) de o time A ganhar. */
export function winChance(a: Skill[], b: Skill[]): number {
  const toTeam = (t: Skill[]) =>
    t.map((p) => rating({ mu: p.mu, sigma: p.sigma }));
  return predictWin([toTeam(a), toTeam(b)])[0];
}

/** Todas as combinações de k itens (em ordem). */
function combinations<T>(items: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (items.length < k) return [];
  const [head, ...rest] = items;
  return [
    ...combinations(rest, k - 1).map((c) => [head, ...c]),
    ...combinations(rest, k),
  ];
}

/** Todas as divisões em dois times iguais, sem repetir espelhos. */
export function allSplits(players: Skill[]): Split[] {
  if (players.length < 2 || players.length % 2 !== 0)
    throw new Error("Precisa de um número par de jogadores.");
  const size = players.length / 2;
  const [first, ...rest] = players;
  return combinations(rest, size - 1).map((mates) => {
    const a = [first, ...mates];
    const ids = new Set(a.map((p) => p.id));
    const b = players.filter((p) => !ids.has(p.id));
    return {
      teamA: a.map((p) => p.id),
      teamB: b.map((p) => p.id),
      winA: winChance(a, b),
    };
  });
}

/**
 * Melhor divisão. Entre as que ficam a até `tolerance` da melhor, sorteia uma:
 * assim a mesma turma não cai sempre nos mesmos times (e "sortear de novo" muda algo).
 */
export function balanceTeams(
  players: Skill[],
  opts: {
    tolerance?: number;
    random?: () => number;
    /** Dois jogadores que não podem cair no mesmo time (os capitães). */
    apart?: readonly [string, string];
  } = {},
): Split {
  const { tolerance = 0.01, random = Math.random, apart } = opts;
  const splits = allSplits(players).filter(
    (s) => !apart || s.teamA.includes(apart[0]) !== s.teamA.includes(apart[1]),
  );
  if (!splits.length) throw new Error("Nenhuma divisão separa os capitães.");
  const gap = (s: Split) => Math.abs(s.winA - 0.5);
  const best = Math.min(...splits.map(gap));
  const near = splits.filter((s) => gap(s) <= best + tolerance + 1e-12);
  const pick = near[Math.floor(random() * near.length)] ?? near[0];
  // Sorteia também qual lado vira "A", para A não ser sempre o do primeiro da lista.
  if (random() < 0.5)
    return { teamA: pick.teamB, teamB: pick.teamA, winA: 1 - pick.winA };
  return pick;
}

/** Capitão sugerido: quem tem a maior nota no time. */
export function strongest(team: string[], skills: Map<string, Skill>): string {
  return [...team].sort((x, y) => {
    const a = skills.get(x)!;
    const b = skills.get(y)!;
    return (
      displayRating(b.mu, b.sigma) - displayRating(a.mu, a.sigma) ||
      x.localeCompare(y)
    );
  })[0];
}
