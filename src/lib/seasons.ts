/**
 * Temporadas: a classificação de cada temporada recomeça do zero (todo mundo
 * com 1000 RP) e soma, em ordem, o RP fixo de cada partida encerrada dentro
 * dela (rp-fixo.ts). O OpenSkill (usado no balanceamento) continua andando
 * normalmente, sem reset.
 */
import { RP_BASE } from "./balance";
import { rpAsRating, rpDelta } from "./rp-fixo";
import type { Team } from "./veto";

/** SUPOSIÇÃO (revisar com o Gui): mínimo de partidas na temporada para disputar o título. */
export const MIN_SEASON_MATCHES = 5;

export type SeasonMatch = {
  id: string;
  winner: Team;
  /** Jogadores e time de cada um. */
  roster: { playerId: string; team: Team; perfFactor?: number | null; rpDelta?: number }[];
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
  const rp = new Map<string, number>();
  const played = new Map<string, number>();
  const wins = new Map<string, number>();

  for (const m of matches) {
    if (!m.roster.some((r) => r.team === "A") || !m.roster.some((r) => r.team === "B")) continue;
    for (const r of m.roster) {
      const won = r.team === m.winner;
      rp.set(r.playerId, (rp.get(r.playerId) ?? RP_BASE) + (r.rpDelta ?? rpDelta(won, null)));
      played.set(r.playerId, (played.get(r.playerId) ?? 0) + 1);
      if (won) wins.set(r.playerId, (wins.get(r.playerId) ?? 0) + 1);
    }
  }

  const rows = [...rp.entries()].map(([playerId, total]) => ({
    playerId,
    rating: rpAsRating(total),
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
