/**
 * Temporadas: a classificação de cada temporada recomeça do zero (todo mundo
 * com a nota inicial do OpenSkill) e é recalculada repetindo, em ordem, as
 * partidas encerradas dentro dela. A nota geral (usada no balanceamento)
 * continua andando normalmente, sem reset.
 */
import { rating } from "openskill";
import { displayRating } from "./balance";
import { rateMatch } from "./result";
import type { Team } from "./veto";

/** SUPOSIÇÃO (revisar com o Gui): mínimo de partidas na temporada para disputar o título. */
export const MIN_SEASON_MATCHES = 5;

export type SeasonMatch = {
  id: string;
  winner: Team;
  /** Jogadores e time de cada um. */
  roster: { playerId: string; team: Team; perfFactor?: number | null }[];
};

export type SeasonRow = {
  playerId: string;
  rating: number;
  played: number;
  wins: number;
  /** 1, 2, 3... só para quem tem o mínimo de partidas; nulo para o resto. */
  position: number | null;
};

/** Classificação da temporada a partir das partidas (já em ordem de encerramento). */
export function seasonTable(
  matches: SeasonMatch[],
  min = MIN_SEASON_MATCHES,
): SeasonRow[] {
  const start = rating();
  const skill = new Map<string, { mu: number; sigma: number }>();
  const played = new Map<string, number>();
  const wins = new Map<string, number>();
  const get = (id: string) => skill.get(id) ?? { mu: start.mu, sigma: start.sigma };

  for (const m of matches) {
    const side = (t: Team) =>
      m.roster
        .filter((r) => r.team === t)
        .map((r) => ({ id: r.playerId, ...get(r.playerId) }));
    const a = side("A");
    const b = side("B");
    if (!a.length || !b.length) continue;
    const factors = new Map(m.roster.map((r) => [r.playerId, r.perfFactor ?? null]));
    for (const [id, s] of rateMatch(a, b, m.winner, factors)) skill.set(id, s);
    for (const r of m.roster) {
      played.set(r.playerId, (played.get(r.playerId) ?? 0) + 1);
      if (r.team === m.winner)
        wins.set(r.playerId, (wins.get(r.playerId) ?? 0) + 1);
    }
  }

  const rows = [...skill.entries()].map(([playerId, s]) => ({
    playerId,
    rating: displayRating(s.mu, s.sigma),
    played: played.get(playerId) ?? 0,
    wins: wins.get(playerId) ?? 0,
    position: null as number | null,
  }));
  rows.sort(
    (x, y) =>
      Number(y.played >= min) - Number(x.played >= min) ||
      y.rating - x.rating ||
      y.wins - x.wins ||
      y.played - x.played ||
      x.playerId.localeCompare(y.playerId),
  );
  let pos = 0;
  for (const r of rows) if (r.played >= min) r.position = ++pos;
  return rows;
}

/** Nome sugerido para a próxima temporada, ex. "Temporada 2 · Janeiro 2027". */
export function suggestSeasonName(count: number, now = new Date()): string {
  const month = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  }).format(now);
  const label = month.charAt(0).toUpperCase() + month.slice(1).replace(" de ", " ");
  return `Temporada ${count + 1} · ${label}`;
}
