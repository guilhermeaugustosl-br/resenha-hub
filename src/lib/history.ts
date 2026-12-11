/**
 * Histórico de partidas: filtros da lista e montagem do scoreboard.
 * Funções puras, sem banco.
 */
import { displayRating } from "./balance";
import { aggregateStats } from "./matchzy";
import type { Team } from "./veto";

export const PAGE_SIZE = 20;

export type HistoryFilters = {
  map?: string;
  player?: string;
  /** Datas "AAAA-MM-DD" no horário de Brasília. */
  from?: string;
  to?: string;
  /** "treino" só treinos, "valendo" só partidas que contam; vazio = todas. */
  kind?: "treino" | "valendo";
  page: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9_]{2,32}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const one = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

function validDay(v: string | undefined): string | undefined {
  if (!v || !DAY.test(v)) return undefined;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v)
    ? v
    : undefined;
}

/** Lê os filtros da URL. Valor inválido é ignorado (sem erro na cara de ninguém). */
export function parseFilters(
  sp: Record<string, string | string[] | undefined>,
): HistoryFilters {
  const map = one(sp.mapa);
  const player = one(sp.jogador);
  const page = Number.parseInt(one(sp.pagina) ?? "1", 10);
  const kind = one(sp.tipo);
  return {
    map: map && SLUG.test(map) ? map : undefined,
    player: player && UUID.test(player) ? player : undefined,
    from: validDay(one(sp.de)),
    to: validDay(one(sp.ate)),
    kind: kind === "treino" || kind === "valendo" ? kind : undefined,
    page: Number.isFinite(page) && page >= 1 && page <= 1000 ? page : 1,
  };
}

/** Início do dia (de) e início do dia seguinte (até), em Brasília (UTC−3, sem horário de verão). */
export function dayRange(f: Pick<HistoryFilters, "from" | "to">): {
  from?: Date;
  until?: Date;
} {
  const from = f.from ? new Date(`${f.from}T00:00:00-03:00`) : undefined;
  let until: Date | undefined;
  if (f.to) {
    until = new Date(`${f.to}T00:00:00-03:00`);
    until.setUTCDate(until.getUTCDate() + 1);
  }
  return { from, until };
}

/** Monta a query string da lista mantendo os filtros (para paginação e links). */
export function filtersQuery(
  f: HistoryFilters,
  patch: Partial<HistoryFilters> = {},
): string {
  const g = { ...f, ...patch };
  const q = new URLSearchParams();
  if (g.map) q.set("mapa", g.map);
  if (g.player) q.set("jogador", g.player);
  if (g.from) q.set("de", g.from);
  if (g.to) q.set("ate", g.to);
  if (g.kind) q.set("tipo", g.kind);
  if (g.page > 1) q.set("pagina", String(g.page));
  const s = q.toString();
  return s ? `?${s}` : "";
}

export type StatRow = {
  playerId: string;
  mapOrder: number;
  kills: number;
  deaths: number;
  assists: number;
  damage: number;
  headshotKills: number;
  roundsPlayed: number;
  mvps: number;
};

export type MatchPlayerInfo = {
  playerId: string;
  nickname: string;
  team: Team;
  muBefore: number;
  sigmaBefore: number;
  muAfter: number | null;
  sigmaAfter: number | null;
};

export type ScoreLine = {
  playerId: string;
  nickname: string;
  team: Team;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  /** Kills − mortes. */
  diff: number | null;
  adr: number | null;
  hsPct: number | null;
  mvps: number | null;
  ratingBefore: number;
  ratingAfter: number | null;
  ratingDelta: number | null;
};

/**
 * Scoreboard de um mapa (mapOrder) ou da série toda (mapOrder nulo).
 * Quem não tem stats (ex.: jogador de teste, servidor sem MatchZy) aparece com traço.
 * Ordena por time e depois por kills, ADR e nick.
 */
export function scoreboard(
  players: MatchPlayerInfo[],
  stats: StatRow[],
  mapOrder: number | null,
): ScoreLine[] {
  const lines = players.map((p): ScoreLine => {
    const rows = stats.filter(
      (s) =>
        s.playerId === p.playerId &&
        (mapOrder === null || s.mapOrder === mapOrder),
    );
    const before = displayRating(p.muBefore, p.sigmaBefore);
    const after =
      p.muAfter !== null && p.sigmaAfter !== null
        ? displayRating(p.muAfter, p.sigmaAfter)
        : null;
    const base = {
      playerId: p.playerId,
      nickname: p.nickname,
      team: p.team,
      ratingBefore: before,
      ratingAfter: after,
      ratingDelta:
        after === null ? null : Math.round((after - before) * 100) / 100,
    };
    if (!rows.length)
      return {
        ...base,
        kills: null,
        deaths: null,
        assists: null,
        diff: null,
        adr: null,
        hsPct: null,
        mvps: null,
      };
    const t = aggregateStats(rows);
    return {
      ...base,
      kills: t.kills,
      deaths: t.deaths,
      assists: t.assists,
      diff: t.kills - t.deaths,
      adr: t.adr,
      hsPct: t.hsPct,
      mvps: rows.reduce((a, r) => a + r.mvps, 0),
    };
  });
  return lines.sort(
    (a, b) =>
      a.team.localeCompare(b.team) ||
      (b.kills ?? -1) - (a.kills ?? -1) ||
      (b.adr ?? -1) - (a.adr ?? -1) ||
      a.nickname.localeCompare(b.nickname),
  );
}

/** "+1,23" / "−0,50" / "0,00" (sinal de menos de verdade, vírgula decimal). */
export function signed(n: number, digits = 2): string {
  const s = Math.abs(n).toFixed(digits).replace(".", ",");
  if (n > 0) return `+${s}`;
  if (n < 0) return `−${s}`;
  return s;
}
