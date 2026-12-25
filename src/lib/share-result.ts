/**
 * Dados da imagem "Compartilhar resultado" (página da partida).
 * Só organiza o que a página já calculou: Rating, MVP e RP chegam prontos e nada
 * é recalculado aqui. Vai para o navegador, então leva só o que aparece na arte
 * (sem ids, fotos, SteamID, servidor nem dados do lobby).
 */
import { dateBR, formatLabel } from "./format";
import type { MatchSituation, ScoreLine } from "./history";
import type { MatchDetail } from "./history-db";
import type { RpEntry } from "./rp";
import type { Team } from "./veto";

export type SharePlayer = {
  nickname: string;
  /** "24/15/6"; nulo sem stats do servidor. */
  kda: string | null;
  rating: number | null;
  /** Jogou menos da metade dos rounds: o Rating aparece, mas não conta. */
  fewRounds: boolean;
  /** RP ganho ou perdido nesta partida; nulo quando não existe. */
  rp: number | null;
  mvp: boolean;
};

export type ShareTeam = { name: string; score: number | null; players: SharePlayer[] };

export type ShareResult = {
  fileName: string;
  format: string;
  practice: boolean;
  date: string | null;
  /** Placar de cada mapa na ordem vencedor x perdedor. */
  maps: { name: string; slug: string; winner: number | null; loser: number | null }[];
  winner: ShareTeam;
  loser: ShareTeam;
  mvp: (SharePlayer & { teamName: string }) | null;
  /** Colunas que aparecem: só dado que existe e é confiável. */
  hasKda: boolean;
  hasRating: boolean;
  hasRp: boolean;
  /** Por que faltam stats, Rating ou MVP (nulo = não falta nada). */
  note: string | null;
};

const slugify = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Nulo se a partida não tem vencedor (em andamento ou anulada): não há resultado para mostrar. */
export function shareResult({
  match: d,
  lines,
  mvp,
  situation,
  official,
  rp,
  teamName,
  score,
}: {
  match: Pick<MatchDetail, "winner" | "finished" | "format" | "practice" | "finishedAt" | "maps">;
  /** Placar da série toda (`scoreboard` sem filtro de mapa). */
  lines: ScoreLine[];
  /** MVP da série (`matchMvp`). */
  mvp: ScoreLine | null;
  /** Situação dos dados do servidor (`matchSituation`); nula sem stats. */
  situation: MatchSituation | null;
  /** Rating e MVP oficiais (`officialMatch`). Sem isso, a arte não mostra MVP. */
  official: boolean;
  /** RP desta partida (`rpLedger().byMatch`); ausente em treino. */
  rp: Map<string, RpEntry> | undefined;
  teamName: Record<Team, string>;
  score: Record<Team, number | null>;
}): ShareResult | null {
  if (!d.finished || !d.winner) return null;
  const w = d.winner;
  const l: Team = w === "A" ? "B" : "A";
  // Stats que não chegaram inteiras não entram; Rating e MVP, só os oficiais. Treino não vale
  // RP e por isso nunca tem MVP oficial: mostra o Rating se os dados estão completos, sem MVP.
  const hasKda = situation !== null && situation !== "incompleta";
  const hasRating = situation === "completa" && (official || d.practice);
  const mvpId = official && !d.practice ? (mvp?.playerId ?? null) : null;
  const player = (x: ScoreLine): SharePlayer => ({
    nickname: x.nickname,
    kda: !hasKda || x.kills === null ? null : `${x.kills}/${x.deaths}/${x.assists}`,
    rating: hasRating ? x.impact : null,
    fewRounds: hasRating && x.fewRounds,
    rp: rp?.get(x.playerId)?.delta ?? null,
    mvp: x.playerId === mvpId,
  });
  const team = (t: Team): ShareTeam => ({
    name: teamName[t],
    score: score[t],
    players: lines.filter((x) => x.team === t).map(player),
  });
  const best = lines.find((x) => x.playerId === mvpId);
  const date = d.finishedAt ? dateBR.format(d.finishedAt) : null;
  return {
    fileName: `${["resenha-hub", ...d.maps.map((m) => slugify(m.name)), date?.replaceAll("/", "-")].filter(Boolean).join("-")}.png`,
    format: formatLabel[d.format],
    practice: d.practice,
    date,
    maps: d.maps.map((m) => ({
      name: m.name,
      slug: m.slug,
      winner: w === "A" ? m.scoreA : m.scoreB,
      loser: w === "A" ? m.scoreB : m.scoreA,
    })),
    winner: team(w),
    loser: team(l),
    mvp: best ? { ...player(best), teamName: teamName[best.team] } : null,
    hasKda,
    hasRating,
    hasRp: lines.some((x) => rp?.has(x.playerId)),
    note:
      situation === null
        ? "Sem stats do servidor nesta partida."
        : !hasKda
          ? "As stats do servidor não chegaram completas nesta partida."
          : !hasRating
            ? "Sem Rating e MVP oficiais nesta partida."
            : d.practice
              ? "Partida de treino: não vale RP e não tem MVP oficial."
              : null,
  };
}
