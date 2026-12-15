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
  /** Multi-kills por round (k5 = ace). Opcionais: linhas antigas não têm. */
  k1?: number;
  k2?: number;
  k3?: number;
  k4?: number;
  aces?: number;
  firstKills?: number;
  firstDeaths?: number;
  kastRounds?: number;
  clutchesWon?: number;
  utilityDamage?: number;
};

export type MatchPlayerInfo = {
  playerId: string;
  nickname: string;
  team: Team;
  muBefore: number;
  sigmaBefore: number;
  muAfter: number | null;
  sigmaAfter: number | null;
  avatarUrl?: string | null;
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
  rounds: number | null;
  /** K/D (kills ÷ mortes; mortes 0 conta como 1). */
  kd: number | null;
  /** Kills por round. */
  kpr: number | null;
  hs: number | null;
  /** % de rounds com kill, assist, sobrevivência ou trade. */
  kastPct: number | null;
  firstKills: number | null;
  firstDeaths: number | null;
  k2: number | null;
  k3: number | null;
  k4: number | null;
  aces: number | null;
  clutchesWon: number | null;
  utilityDamage: number | null;
  /** Desempenho no estilo HLTV 1.0 (1,00 = média). */
  impact: number | null;
  avatarUrl: string | null;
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
      avatarUrl: p.avatarUrl ?? null,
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
        ...NO_DETAIL,
      };
    const t = aggregateStats(rows);
    const sum = (k: keyof StatRow) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    const rounds = sum("roundsPlayed");
    const kast = sum("kastRounds");
    return {
      ...base,
      kills: t.kills,
      deaths: t.deaths,
      assists: t.assists,
      diff: t.kills - t.deaths,
      adr: t.adr,
      hsPct: t.hsPct,
      mvps: sum("mvps"),
      rounds,
      kd: Math.round((t.kills / Math.max(1, t.deaths)) * 100) / 100,
      kpr: rounds ? Math.round((t.kills / rounds) * 100) / 100 : null,
      hs: sum("headshotKills"),
      // KAST só existe nas linhas gravadas depois da migração 0024.
      kastPct: rounds && kast ? Math.round((kast / rounds) * 1000) / 10 : null,
      firstKills: sum("firstKills"),
      firstDeaths: sum("firstDeaths"),
      k2: sum("k2"),
      k3: sum("k3"),
      k4: sum("k4"),
      aces: sum("aces"),
      clutchesWon: sum("clutchesWon"),
      utilityDamage: sum("utilityDamage"),
      impact: impactRating({
        kills: t.kills,
        deaths: t.deaths,
        rounds,
        k1: sum("k1"),
        k2: sum("k2"),
        k3: sum("k3"),
        k4: sum("k4"),
        k5: sum("aces"),
      }),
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

const NO_DETAIL = {
  rounds: null,
  kd: null,
  kpr: null,
  hs: null,
  kastPct: null,
  firstKills: null,
  firstDeaths: null,
  k2: null,
  k3: null,
  k4: null,
  aces: null,
  clutchesWon: null,
  utilityDamage: null,
  impact: null,
} as const;

/**
 * Desempenho de um jogador na partida, na fórmula pública do HLTV Rating 1.0:
 * kills por round, sobrevivência e rounds com multi-kill, cada um dividido pela
 * média do CS profissional. 1,00 é a média; acima de 1,20 é jogo muito bom.
 * Sem os rounds de 1 kill (linhas antigas), estima 1k = kills − abates em multi-kills.
 */
export function impactRating(s: {
  kills: number;
  deaths: number;
  rounds: number;
  k1: number;
  k2: number;
  k3: number;
  k4: number;
  k5: number;
}): number | null {
  if (!s.rounds) return null;
  const multi = 2 * s.k2 + 3 * s.k3 + 4 * s.k4 + 5 * s.k5;
  const k1 = s.k1 || Math.max(0, s.kills - multi);
  const kill = s.kills / s.rounds / 0.679;
  const survival = Math.max(0, s.rounds - s.deaths) / s.rounds / 0.317;
  const rmk = (k1 + 4 * s.k2 + 9 * s.k3 + 16 * s.k4 + 25 * s.k5) / s.rounds / 1.277;
  return Math.round(((kill + 0.7 * survival + rmk) / 2.7) * 100) / 100;
}

/**
 * MVP da partida: maior Impacto entre todos; empate vai para ADR e depois kills.
 * Nulo sem stats.
 */
export function matchMvp(lines: ScoreLine[]): ScoreLine | null {
  const withStats = lines.filter((l) => l.impact !== null);
  if (!withStats.length) return null;
  return [...withStats].sort(
    (a, b) =>
      b.impact! - a.impact! ||
      (b.adr ?? 0) - (a.adr ?? 0) ||
      (b.kills ?? 0) - (a.kills ?? 0),
  )[0];
}

export type Highlight = {
  key: string;
  label: string;
  value: string;
  line: ScoreLine;
};

/**
 * Destaques da partida (um jogador por categoria). Categoria sem ninguém
 * acima de zero não aparece (ex.: partida antiga sem first kills).
 */
export function matchHighlights(lines: ScoreLine[]): Highlight[] {
  const pick = (
    key: string,
    label: string,
    get: (l: ScoreLine) => number | null,
    fmt: (v: number) => string = (v) => String(v),
  ): Highlight | null => {
    let best: ScoreLine | null = null;
    for (const l of lines) {
      const v = get(l);
      if (v === null || v <= 0) continue;
      if (!best || v > get(best)!) best = l;
    }
    return best ? { key, label, value: fmt(get(best)!), line: best } : null;
  };
  const multi = (l: ScoreLine) =>
    l.k3 === null ? null : (l.k3 ?? 0) + (l.k4 ?? 0) + (l.aces ?? 0);
  return [
    pick("kills", "Mais kills", (l) => l.kills),
    pick("adr", "Maior ADR", (l) => l.adr, (v) => v.toFixed(1).replace(".", ",")),
    pick("hs", "Mais headshots", (l) => l.hs),
    pick("kast", "Melhor KAST", (l) => l.kastPct, (v) => `${v.toFixed(1).replace(".", ",")}%`),
    pick("fk", "Mais first kills", (l) => l.firstKills),
    pick("multi", "Mais rounds com 3+ kills", multi),
    pick("clutch", "Mais clutches", (l) => l.clutchesWon),
    pick("util", "Dano de utilitária", (l) => l.utilityDamage),
  ].filter((h): h is Highlight => h !== null);
}

/** Média simples, ignorando nulos. Nulo se não sobrar nenhum valor. */
export function average(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** "+1,23" / "−0,50" / "0,00" (sinal de menos de verdade, vírgula decimal). */
export function signed(n: number, digits = 2): string {
  const s = Math.abs(n).toFixed(digits).replace(".", ",");
  if (n > 0) return `+${s}`;
  if (n < 0) return `−${s}`;
  return s;
}
