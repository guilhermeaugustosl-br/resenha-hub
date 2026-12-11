/**
 * Raio-X dos mapas: números de cada mapa a partir dos mapas jogados, do veto
 * e das stats do MatchZy. Funções puras; as consultas ficam em mapas-db.ts.
 */
import { aggregateStats } from "./matchzy";

export type MapaJogado = {
  mapId: string;
  matchId: string;
  scoreA: number;
  scoreB: number;
  teamAStartSide: "CT" | "T" | null;
  pickedBy: "A" | "B" | null;
};

export type StatLinha = {
  mapId: string;
  playerId: string;
  nickname: string;
  kills: number;
  deaths: number;
  assists: number;
  damage: number;
  headshotKills: number;
  roundsPlayed: number;
};

export type Destaque = {
  playerId: string;
  nickname: string;
  mapas: number;
  kd: number;
  adr: number | null;
};

export type RaioX = {
  mapId: string;
  jogados: number;
  /** Média de rounds por mapa (null se nunca jogado). */
  mediaRounds: number | null;
  /** Placar mais apertado e mais largo, como "13 x 11". */
  maisApertado: string | null;
  maisLargo: string | null;
  /** % de mapas vencidos por quem começou de CT (null sem dado de lado). */
  vitoriaComecouCT: number | null;
  /** % de mapas vencidos por quem escolheu o mapa (null sem picks). */
  vitoriaQuemEscolheu: number | null;
  bans: number;
  picks: number;
  destaques: Destaque[];
};

/** Mínimo de mapas jogados para aparecer nos destaques de um mapa. */
export const MIN_MAPAS_DESTAQUE = 2;

const pct = (a: number, b: number) =>
  b === 0 ? null : Math.round((a / b) * 1000) / 10;

export function raioX(
  mapId: string,
  jogados: MapaJogado[],
  veto: { mapId: string; kind: "ban" | "pick" | "side" }[],
  stats: StatLinha[],
  min = MIN_MAPAS_DESTAQUE,
): RaioX {
  const deste = jogados.filter((j) => j.mapId === mapId);
  const placar = (j: MapaJogado) =>
    `${Math.max(j.scoreA, j.scoreB)} x ${Math.min(j.scoreA, j.scoreB)}`;
  const dif = (j: MapaJogado) => Math.abs(j.scoreA - j.scoreB);
  const ord = [...deste].sort((x, y) => dif(x) - dif(y));

  const comLado = deste.filter((j) => j.teamAStartSide);
  const ctVenceu = comLado.filter((j) => {
    const venceuA = j.scoreA > j.scoreB;
    return (j.teamAStartSide === "CT") === venceuA;
  }).length;

  const comPick = deste.filter((j) => j.pickedBy);
  const pickVenceu = comPick.filter(
    (j) => (j.scoreA > j.scoreB ? "A" : "B") === j.pickedBy,
  ).length;

  const porJogador = new Map<string, StatLinha[]>();
  for (const s of stats.filter((s) => s.mapId === mapId))
    porJogador.set(s.playerId, [...(porJogador.get(s.playerId) ?? []), s]);
  const destaques: Destaque[] = [...porJogador.values()]
    .filter((rows) => rows.length >= min)
    .map((rows) => {
      const a = aggregateStats(rows);
      return {
        playerId: rows[0].playerId,
        nickname: rows[0].nickname,
        mapas: rows.length,
        kd: Math.round((a.kills / Math.max(1, a.deaths)) * 100) / 100,
        adr: a.adr,
      };
    })
    .sort((x, y) => y.kd - x.kd || (y.adr ?? 0) - (x.adr ?? 0))
    .slice(0, 3);

  return {
    mapId,
    jogados: deste.length,
    mediaRounds: deste.length
      ? Math.round(
          (deste.reduce((s, j) => s + j.scoreA + j.scoreB, 0) / deste.length) *
            10,
        ) / 10
      : null,
    maisApertado: ord.length ? placar(ord[0]) : null,
    maisLargo: ord.length ? placar(ord[ord.length - 1]) : null,
    vitoriaComecouCT: pct(ctVenceu, comLado.length),
    vitoriaQuemEscolheu: pct(pickVenceu, comPick.length),
    bans: veto.filter((v) => v.mapId === mapId && v.kind === "ban").length,
    picks: veto.filter((v) => v.mapId === mapId && v.kind === "pick").length,
    destaques,
  };
}

/** Vitórias e derrotas de um jogador em cada mapa. */
export function meuRecord(
  jogados: (MapaJogado & { meuTime: "A" | "B" })[],
): Map<string, { v: number; d: number }> {
  const out = new Map<string, { v: number; d: number }>();
  for (const j of jogados) {
    const r = out.get(j.mapId) ?? { v: 0, d: 0 };
    const venceu = (j.scoreA > j.scoreB ? "A" : "B") === j.meuTime;
    if (venceu) r.v++;
    else r.d++;
    out.set(j.mapId, r);
  }
  return out;
}
