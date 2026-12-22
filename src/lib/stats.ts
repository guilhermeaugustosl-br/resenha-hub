/**
 * Estatísticas individuais (sem banco): somas e médias a partir das linhas
 * de match_player_map_stats que o MatchZy manda a cada round.
 */

export type MapStatRow = {
  kills: number;
  deaths: number;
  assists: number;
  damage: number;
  headshotKills: number;
  roundsPlayed: number;
  mvps: number;
};

export type StatTotals = {
  kills: number;
  deaths: number;
  assists: number;
  damage: number;
  headshotKills: number;
  rounds: number;
  mvps: number;
  /** K/D com 2 casas; null se ainda não há abates nem mortes. */
  kd: number | null;
  /** Dano médio por round; null sem rounds. */
  adr: number | null;
  /** % de abates com tiro na cabeça; null sem abates. */
  hsPct: number | null;
};

const round = (x: number, places: number) => {
  const f = 10 ** places;
  return Math.round(x * f) / f;
};

export function kdRatio(kills: number, deaths: number): number | null {
  if (!kills && !deaths) return null;
  return round(kills / Math.max(deaths, 1), 2);
}

export function sumStats(rows: MapStatRow[]): StatTotals {
  const t = rows.reduce(
    (a, r) => ({
      kills: a.kills + r.kills,
      deaths: a.deaths + r.deaths,
      assists: a.assists + r.assists,
      damage: a.damage + r.damage,
      headshotKills: a.headshotKills + r.headshotKills,
      rounds: a.rounds + r.roundsPlayed,
      mvps: a.mvps + r.mvps,
    }),
    { kills: 0, deaths: 0, assists: 0, damage: 0, headshotKills: 0, rounds: 0, mvps: 0 },
  );
  return {
    ...t,
    kd: kdRatio(t.kills, t.deaths),
    adr: t.rounds ? round(t.damage / t.rounds, 1) : null,
    hsPct: t.kills ? round((t.headshotKills / t.kills) * 100, 1) : null,
  };
}

/** Para destaques de média (K/D, ADR, HS%): mínimo de partidas com stats. */
export const MIN_MATCHES_FOR_AVERAGES = 3;

export type LeaderInput = {
  id: string;
  nickname: string;
  statMatches: number;
  wins: number;
  totals: StatTotals;
  /** Quantas vezes foi o MVP da partida (maior Impacto, ver matchMvp). */
  matchMvps?: number;
  /** Rating médio das partidas com stats (média do Rating de cada partida). */
  avgRating?: number | null;
  /** Para desempate: RP e Rating (mesmo provisório). */
  rp?: number;
  tieRating?: number | null;
};

export type Highlight = {
  key: "rating" | "kd" | "adr" | "hsPct" | "mvps" | "kills" | "wins";
  label: string;
  playerId: string;
  nickname: string;
  value: string;
};

const fmt1 = (x: number) => x.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmt2 = (x: number) => x.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Destaques do ranking. Médias só contam quem tem partidas suficientes, para
 * um jogo sortudo não dominar. Empate: maior RP, depois maior Rating, depois
 * mais partidas e, por fim, o nick.
 */
export function pickHighlights(players: LeaderInput[], minMatches = MIN_MATCHES_FOR_AVERAGES): Highlight[] {
  const defs: {
    key: Highlight["key"];
    label: string;
    get: (p: LeaderInput) => number | null;
    average: boolean;
    show: (x: number) => string;
  }[] = [
    { key: "rating", label: "Maior Rating", get: (p) => p.avgRating ?? null, average: true, show: fmt2 },
    { key: "kd", label: "Melhor K/D", get: (p) => p.totals.kd, average: true, show: fmt2 },
    { key: "adr", label: "Maior ADR", get: (p) => p.totals.adr, average: true, show: fmt1 },
    { key: "hsPct", label: "Maior taxa de HS", get: (p) => p.totals.hsPct, average: true, show: (x) => `${fmt1(x)}%` },
    { key: "mvps", label: "Mais MVPs de partida", get: (p) => p.matchMvps || null, average: false, show: String },
    { key: "kills", label: "Mais abates", get: (p) => p.totals.kills || null, average: false, show: String },
    { key: "wins", label: "Mais vitórias", get: (p) => p.wins || null, average: false, show: String },
  ];
  const out: Highlight[] = [];
  for (const d of defs) {
    const pool = players.filter((p) => d.get(p) !== null && (!d.average || p.statMatches >= minMatches));
    if (!pool.length) continue;
    const best = [...pool].sort(
      (a, b) =>
        d.get(b)! - d.get(a)! ||
        (b.rp ?? 0) - (a.rp ?? 0) ||
        (b.tieRating ?? -1) - (a.tieRating ?? -1) ||
        b.statMatches - a.statMatches ||
        a.nickname.localeCompare(b.nickname),
    )[0];
    out.push({ key: d.key, label: d.label, playerId: best.id, nickname: best.nickname, value: d.show(d.get(best)!) });
  }
  return out;
}

/** Sequência atual de vitórias (+) ou derrotas (−), das partidas mais novas para as mais velhas. */
export function currentStreak(resultsNewestFirst: boolean[]): number {
  if (!resultsNewestFirst.length) return 0;
  const first = resultsNewestFirst[0];
  let n = 0;
  for (const r of resultsNewestFirst) {
    if (r !== first) break;
    n++;
  }
  return first ? n : -n;
}
