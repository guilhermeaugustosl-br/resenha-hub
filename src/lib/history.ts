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
  /** Fator do Rating gravado no fim; nulo = o Rating não entrou no RP. */
  perfFactor?: number | null;
  /** RP fixo antes e depois (rp.ts), em unidades de rating; sem ele usa o μ/σ. */
  rpBefore?: number;
  rpAfter?: number | null;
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
  /** Rating da partida (playerRating; 1,00 = média). */
  impact: number | null;
  avatarUrl: string | null;
  ratingBefore: number;
  ratingAfter: number | null;
  ratingDelta: number | null;
  /** Jogou menos de MIN_ROUND_SHARE dos rounds: Rating aparece, mas não conta. */
  fewRounds: boolean;
};

/** Fração mínima dos rounds da série para o Rating contar (fator, MVP, média). */
export const MIN_ROUND_SHARE = 0.5;

/** Placar oficial de um mapa (nulos enquanto não foi salvo). */
export type MapScore = { order: number; scoreA: number | null; scoreB: number | null };

/**
 * Rounds da série (ou de um mapa, com mapOrder): soma do placar oficial de cada
 * mapa jogado. Sem placar, usa o maior rounds_played gravado naquele mapa.
 */
export function seriesRounds(maps: MapScore[], stats: StatRow[], mapOrder: number | null = null): number {
  const orders = new Set<number>([
    ...maps.filter((m) => m.scoreA !== null && m.scoreB !== null).map((m) => m.order),
    ...stats.map((s) => s.mapOrder),
  ]);
  let total = 0;
  for (const order of orders) {
    if (mapOrder !== null && order !== mapOrder) continue;
    const m = maps.find((x) => x.order === order);
    total +=
      m && m.scoreA !== null && m.scoreB !== null
        ? m.scoreA + m.scoreB
        : Math.max(0, ...stats.filter((x) => x.mapOrder === order).map((x) => x.roundsPlayed));
  }
  return total;
}

/** Jogou rounds suficientes para o Rating contar. Exatamente 50% conta. */
export function enoughRounds(rounds: number, total: number): boolean {
  return total <= 0 || rounds >= MIN_ROUND_SHARE * total;
}

/**
 * Scoreboard de um mapa (mapOrder) ou da série toda (mapOrder nulo).
 * Quem não tem stats (ex.: jogador de teste, servidor sem MatchZy) aparece com traço.
 * Ordena por time e depois por kills, ADR e nick.
 */
/**
 * Rounds com 2, 3 e 4 kills esperados para quem fez `kills` em `rounds`, se os
 * abates de cada round seguem uma Poisson com média kills/rounds. Usado só na
 * tela, nas partidas que chegaram sem multi-kills (13 e 14/12): nas partidas
 * completas a estimativa fica perto do real (cerca de 3% acima no Rating).
 */
export function estimateMultikills(kills: number, rounds: number): { k2: number; k3: number; k4: number } {
  if (!rounds || !kills) return { k2: 0, k3: 0, k4: 0 };
  const lam = kills / rounds;
  const p = (n: number) => (Math.exp(-lam) * lam ** n) / [1, 1, 2, 6, 24][n];
  return { k2: rounds * p(2), k3: rounds * p(3), k4: rounds * p(4) };
}

export function scoreboard(
  players: MatchPlayerInfo[],
  stats: StatRow[],
  mapOrder: number | null,
  /** Placar oficial dos mapas, para marcar quem jogou poucos rounds. */
  maps: MapScore[] = [],
): ScoreLine[] {
  const total = seriesRounds(maps, stats, mapOrder);
  // Partida sem nenhum 2k/3k/4k gravado: o Rating mostrado usa multi-kills estimados.
  const noMulti = stats.length > 0 && stats.every((s) => !(s.k2 || s.k3 || s.k4));
  const lines = players.map((p): ScoreLine => {
    const rows = stats.filter(
      (s) =>
        s.playerId === p.playerId &&
        (mapOrder === null || s.mapOrder === mapOrder),
    );
    const before = p.rpBefore ?? displayRating(p.muBefore, p.sigmaBefore);
    const after =
      p.rpAfter !== undefined
        ? p.rpAfter
        : p.muAfter !== null && p.sigmaAfter !== null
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
      fewRounds: false,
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
      fewRounds: !enoughRounds(rounds, total),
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
      impact: playerRating({
        kills: t.kills,
        deaths: t.deaths,
        rounds,
        k1: noMulti ? 0 : sum("k1"),
        ...(noMulti ? estimateMultikills(t.kills, rounds) : { k2: sum("k2"), k3: sum("k3"), k4: sum("k4") }),
        k5: sum("aces"),
        damage: sum("damage"),
        assists: t.assists,
        mvps: sum("mvps"),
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

/** Médias da galera usadas como régua nas partes novas do Rating (1,00 = média). */
export const RATING_REF = { adr: 80, apr: 0.23, mvpr: 0.1 } as const;
/** Pesos de cada parte do Rating (as três primeiras são as do HLTV 1.0). */
export const RATING_WEIGHTS = { kill: 1, survival: 0.7, multi: 1, adr: 0.8, assists: 0.6, mvps: 0.5 } as const;

/**
 * Rating da partida do RESENHA HUB: a base do HLTV 1.0 (abates, sobrevivência e
 * multi-kills) mais dano (ADR), assistências e MVPs de round, cada parte
 * dividida pela média da galera e somada com os pesos de RATING_WEIGHTS.
 * Assim quem ajuda o time sem matar (flash, dano, assistência) também sobe.
 * 1,00 continua sendo a média.
 */
export function playerRating(s: {
  kills: number;
  deaths: number;
  rounds: number;
  k1: number;
  k2: number;
  k3: number;
  k4: number;
  k5: number;
  damage: number;
  assists: number;
  mvps: number;
}): number | null {
  if (!s.rounds) return null;
  const w = RATING_WEIGHTS;
  const multi = 2 * s.k2 + 3 * s.k3 + 4 * s.k4 + 5 * s.k5;
  const k1 = s.k1 || Math.max(0, s.kills - multi);
  const kill = s.kills / s.rounds / 0.679;
  const survival = Math.max(0, s.rounds - s.deaths) / s.rounds / 0.317;
  const rmk = (k1 + 4 * s.k2 + 9 * s.k3 + 16 * s.k4 + 25 * s.k5) / s.rounds / 1.277;
  const adr = s.damage / s.rounds / RATING_REF.adr;
  const apr = s.assists / s.rounds / RATING_REF.apr;
  const mvpr = s.mvps / s.rounds / RATING_REF.mvpr;
  const total = w.kill + w.survival + w.multi + w.adr + w.assists + w.mvps;
  const sum =
    w.kill * kill + w.survival * survival + w.multi * rmk + w.adr * adr + w.assists * apr + w.mvps * mvpr;
  return Math.round((sum / total) * 100) / 100;
}

/**
 * MVP da partida: maior Impacto entre todos; empate vai para ADR e depois kills.
 * Nulo sem stats.
 */
export function matchMvp(lines: ScoreLine[]): ScoreLine | null {
  // Quem jogou menos da metade dos rounds não concorre.
  const withStats = lines.filter((l) => l.impact !== null && !l.fewRounds);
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

/**
 * Regras de rounds do servidor (MR12 com prorrogação MR3). Ficam iguais às que o
 * site manda para o MatchZy em buildMatchConfig (mp_maxrounds, mp_overtime_maxrounds).
 */
export const MAP_RULES = { maxRounds: 24, overtimeMaxRounds: 6 } as const;

/**
 * O mapa terminou do jeito normal? 13 com o outro em 11 ou menos, ou, na
 * prorrogação, 16, 19, 22… com o outro de 2 a 4 rounds atrás. Qualquer outro
 * placar final (rendição, W.O., encerramento pelo admin) é antecipado.
 */
export function normalMapEnd(a: number, b: number): boolean {
  const w = Math.max(a, b);
  const l = Math.min(a, b);
  const half = MAP_RULES.maxRounds / 2;
  const ot = MAP_RULES.overtimeMaxRounds / 2;
  if (w === half + 1) return l <= half - 1;
  const k = (w - (half + 1)) / ot; // prorrogação de número k
  if (!Number.isInteger(k) || k < 1) return false;
  const base = half + ot * (k - 1); // placar do perdedor no começo dessa prorrogação
  return l >= base && l <= base + ot - 1;
}

/** Um mapa jogado, para conferir se as stats dele chegaram inteiras. */
export type MapCheck = {
  order: number;
  scoreA: number;
  scoreB: number;
  /** Maior rounds_played gravado no mapa; nulo sem stats. */
  maxRounds: number | null;
  /** O round_end do último round foi aplicado (log ou o evento atual). */
  finalApplied: boolean;
  /** Vencedor que o servidor informou no map_result, se houver. */
  serverWinner?: Team | null;
};

/**
 * Situação dos dados da partida para aplicar o Rating no RP:
 * - hasStats: algum mapa tem stats do MatchZy;
 * - complete: em todo mapa jogado chegou o acumulado do último round;
 * - early: algum mapa acabou antes do fim normal, ou o vencedor do servidor
 *   não é quem tem mais rounds (W.O. ou encerramento pelo admin).
 * O Rating só entra no RP com hasStats, complete e sem early.
 */
export function matchDataQuality(maps: MapCheck[]): {
  hasStats: boolean;
  complete: boolean;
  early: boolean;
} {
  const hasStats = maps.some((m) => m.maxRounds !== null);
  const complete =
    maps.length > 0 &&
    maps.every(
      (m) => m.maxRounds !== null && m.maxRounds === m.scoreA + m.scoreB && m.finalApplied,
    );
  const early = maps.some((m) => {
    const leader = m.scoreA > m.scoreB ? "A" : m.scoreB > m.scoreA ? "B" : null;
    return (
      !normalMapEnd(m.scoreA, m.scoreB) ||
      (m.serverWinner != null && m.serverWinner !== leader)
    );
  });
  return { hasStats, complete, early };
}

/**
 * Situação dos dados de uma partida encerrada, para mostrar (só leitura):
 * - "sem-multikills": nenhum 2k, 3k ou 4k gravado (partidas de 13/12 e 14/12);
 * - "incompleta": rounds gravados diferentes do placar em algum mapa;
 * - "antecipada": algum mapa acabou fora do fim normal (rendição, W.O.);
 * - "completa": tudo certo. Nulo: sem stats.
 * Rating e MVP de quem não é "completa" são estimados.
 */
export type MatchSituation = "completa" | "incompleta" | "antecipada" | "sem-multikills";

export function matchSituation(maps: MapScore[], stats: StatRow[]): MatchSituation | null {
  if (!stats.length) return null;
  const multi = stats.reduce((a, s) => a + (s.k2 ?? 0) + (s.k3 ?? 0) + (s.k4 ?? 0), 0);
  if (multi === 0) return "sem-multikills";
  const played = new Set(stats.map((s) => s.mapOrder));
  const scored = maps.filter((m) => m.scoreA !== null && m.scoreB !== null);
  if (scored.length === 0 || [...played].some((o) => !scored.some((m) => m.order === o)))
    return "incompleta";
  const q = matchDataQuality(
    scored.map((m) => ({
      order: m.order,
      scoreA: m.scoreA!,
      scoreB: m.scoreB!,
      maxRounds: played.has(m.order)
        ? Math.max(...stats.filter((s) => s.mapOrder === m.order).map((s) => s.roundsPlayed))
        : null,
      finalApplied: true,
    })),
  );
  if (!q.complete) return "incompleta";
  return q.early ? "antecipada" : "completa";
}

/** MVP oficial: situação completa e o Rating entrou no RP (algum fator gravado). */
export function officialMatch(situation: MatchSituation | null, players: MatchPlayerInfo[]): boolean {
  return situation === "completa" && players.some((p) => p.perfFactor != null);
}

/** Por que o Rating e o MVP desta partida são estimados (nulo = oficiais). */
export function estimatedReason(situation: MatchSituation | null, official: boolean): string | null {
  if (official || situation === null) return null;
  if (situation === "sem-multikills")
    return "O servidor não mandou os multi-kills desta partida: o Rating usa multi-kills estimados pelos abates por round, e o MVP é estimado.";
  if (situation === "antecipada")
    return "Partida encerrada antes do fim normal (rendição ou W.O.): Rating e MVP estimados, sem efeito no RP.";
  if (situation === "incompleta")
    return "As stats finais do servidor não chegaram completas: Rating e MVP estimados, sem efeito no RP.";
  return "O Rating desta partida não entrou no RP: Rating e MVP estimados.";
}
