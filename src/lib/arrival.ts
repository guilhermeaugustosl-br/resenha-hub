/**
 * Tempo para entrar no servidor depois do "Partida liberada" (pedido do Gui, 23/12):
 *
 * - 5 min de aquecimento. Quem não entrou até lá perde pontos de
 *   comprometimento (igual a faltar no check-in) e a partida começa sozinha.
 * - Mais 5 min (10 min depois da liberação): quem ainda não entrou sai da
 *   partida e do lobby, e a vaga fica aberta para o complete.
 *
 * Só conta quem nunca entrou: quem entrou e caiu não é punido aqui (o capitão
 * pode pedir complete). Quem entrou por complete tem o próprio tempo, contado
 * de quando completou. Funções puras; o banco fica em arrival-db.ts.
 */
import type { Presence } from "./server-state";
import type { Team } from "./veto";

export const ARRIVAL = {
  /** Aquecimento: depois disso a partida começa e quem não entrou perde pontos. */
  warmupMs: 5 * 60_000,
  /** Depois disso quem não entrou sai da partida. */
  kickMs: 10 * 60_000,
} as const;

export type ArrivalPlayer = {
  playerId: string;
  team: Team;
  /** Desde quando conta o tempo dele: a liberação, ou quando entrou por complete. */
  since: Date;
};

export type ArrivalPlan = {
  /** Perdem pontos (não entraram no aquecimento). */
  late: string[];
  /** Mandar o servidor começar (fim do aquecimento). */
  start: boolean;
  /** Saem da partida (não entraram nem nos 5 min seguintes). */
  kick: string[];
};

const never = (p: Presence | undefined) => (p?.connects ?? 0) === 0;

export function arrivalPlan(x: {
  releasedAt: Date;
  now: Date;
  players: ArrivalPlayer[];
  presence: Record<string, Presence> | undefined;
  /** O servidor disse quem está conectado nesta leitura (sem isso, ninguém é punido). */
  clientsKnown: boolean;
  /** Estado do MatchZy da nossa partida (null: outra ou sem leitura). */
  gamestate: string | null;
}): ArrivalPlan {
  const plan: ArrivalPlan = { late: [], start: false, kick: [] };
  if (!x.clientsKnown) return plan;
  const now = x.now.getTime();
  for (const p of x.players) {
    if (!never(x.presence?.[p.playerId])) continue;
    const waited = now - p.since.getTime();
    if (waited >= ARRIVAL.warmupMs) plan.late.push(p.playerId);
    if (waited >= ARRIVAL.kickMs) plan.kick.push(p.playerId);
  }
  // Começa no fim do aquecimento se tem pelo menos 1 jogador de cada time dentro.
  const inTeam = (t: Team) =>
    x.players.some((p) => p.team === t && x.presence?.[p.playerId]?.state === "connected");
  plan.start =
    x.gamestate === "warmup" && now - x.releasedAt.getTime() >= ARRIVAL.warmupMs && inTeam("A") && inTeam("B");
  return plan;
}

export const arrivalTimes = (releasedAt: Date) => ({
  startAt: new Date(releasedAt.getTime() + ARRIVAL.warmupMs),
  kickAt: new Date(releasedAt.getTime() + ARRIVAL.kickMs),
});

/**
 * Aviso no chat do jogo durante o aquecimento (o Gui não via o tempo lá
 * dentro): um na primeira leitura depois da liberação e um a cada minuto.
 * Devolve quantos minutos faltam para começar, ou null se não é hora de avisar.
 * prevAt é a leitura anterior; cada minuto só é avisado uma vez.
 */
export function warmupNoticeMinutes(releasedAt: Date, prevAt: Date | null, now: Date): number | null {
  const total = ARRIVAL.warmupMs / 60_000;
  let left: number | null = null;
  for (let k = 0; k < total; k++) {
    const mark = releasedAt.getTime() + k * 60_000;
    if (mark <= now.getTime() && (!prevAt || prevAt.getTime() < mark)) left = total - k;
  }
  return left;
}
