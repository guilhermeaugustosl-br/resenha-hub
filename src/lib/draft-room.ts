/**
 * Draft Room, parte sem banco: transforma o estado do draft no que a tela
 * mostra. Quem calcula é o Competitive Team Engine (team-engine.ts); aqui só
 * se monta a entrada dele e se escolhe o que sai.
 *
 * A força do OpenSkill (μ e σ) entra e não sai: a resposta vai para o
 * navegador e leva só a chance prevista. As sugestões só saem para o capitão
 * da vez.
 */
import type { CsRole, PlayerRoles } from "./cs-roles";
import { other } from "./draft";
import type { DraftView } from "./draft-db";
import {
  fitRoles,
  projectWinA,
  recommendPicks,
  teamAlerts,
  type DraftState,
  type EnginePlayer,
  type TeamAlert,
} from "./team-engine";
import type { Team } from "./veto";

/** O que a carta do jogador mostra. Mesmos números do perfil e do ranking. */
export type DraftRoomPlayer = {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  isTest: boolean;
  rp: number;
  roles: PlayerRoles;
  /** Partidas válidas (encerradas, com vencedor, fora de treino). */
  played: number;
  wins: number;
  /** Das válidas, quantas têm stats do servidor (base de K/D e ADR). */
  statMatches: number;
  kd: number | null;
  adr: number | null;
  /** Rating médio; `eligible` falso = provisório. null = sem partida com Rating. */
  rating: { avg: number; valid: number; eligible: boolean } | null;
};

export type DraftRoomTeam = {
  captainId: string;
  /** Capitão primeiro, depois na ordem das escolhas. */
  playerIds: string[];
  /** Função que cada jogador ocupa (principal ou secundária). Quem não informou fica de fora. */
  assigned: Record<string, CsRole>;
  /** Das funções-chave do motor (KEY_ROLES), as que o time já tem e as que faltam. */
  covered: CsRole[];
  missing: CsRole[];
  /** Quantos do time não informaram função. */
  unknown: number;
  alerts: TeamAlert[];
  /** Média do Rating de quem tem Rating, e de quantos ela é. */
  rating: { avg: number; players: number } | null;
};

export type BalanceLevel = "balanced" | "slight" | "uneven";

/** Diferença até 50%, em pontos já arredondados como na tela. */
export const BALANCED_UP_TO = 5;
export const SLIGHT_UP_TO = 12;

export function balanceLevel(winA: number): BalanceLevel {
  const gap = Math.abs(Math.round(winA * 100) - 50);
  return gap <= BALANCED_UP_TO ? "balanced" : gap <= SLIGHT_UP_TO ? "slight" : "uneven";
}

export type DraftRoomForecast = {
  /** Chance (0 a 1) do time A. */
  winA: number;
  level: BalanceLevel;
  /** Falso: previsão do fim do draft. Verdadeiro: times completos. */
  final: boolean;
};

export type DraftRoomSuggestion = {
  playerId: string;
  /** Chance prevista (0 a 1) do time que escolhe. */
  win: number;
  newRoles: CsRole[];
  /** Funções-chave que o outro time passaria a cobrir com este jogador. Só informa: não muda a ordem. */
  rivalRoles: CsRole[];
  lowData: boolean;
  reason: string;
};

export type DraftRoomViewer = {
  /** Time de quem está vendo; null para quem ainda não foi escolhido ou só assiste. */
  team: Team | null;
  isCaptain: boolean;
  /** Pode mandar o número do par ou ímpar agora. */
  canChooseNumber: boolean;
  /** É o capitão da vez. */
  canPick: boolean;
  canResetParity: boolean;
  canConfirm: boolean;
  canUndo: boolean;
};

export type DraftRoomView = {
  phase: DraftView["phase"];
  round: number;
  evenTeam: Team;
  chosen: Record<Team, boolean>;
  /** null até os dois capitães escolherem. */
  numbers: DraftView["numbers"];
  /** Só o próprio capitão vê o número que mandou. */
  myNumber: number | null;
  firstPick: Team | null;
  turn: Team | null;
  picks: DraftView["picks"];
  /** Escolhas do draft inteiro (8 no 5x5). */
  totalPicks: number;
  players: Record<string, DraftRoomPlayer>;
  teams: Record<Team, DraftRoomTeam>;
  /** Do maior RP para o menor. */
  available: string[];
  /** null antes do par ou ímpar: sem saber quem começa não há previsão. */
  forecast: DraftRoomForecast | null;
  /** null para todo mundo que não é o capitão da vez. */
  suggestions: DraftRoomSuggestion[] | null;
  viewer: DraftRoomViewer;
};

export type DraftRoomInput = {
  draft: DraftView;
  captains: Record<Team, string>;
  /** Todos os confirmados do lobby, com os capitães. */
  players: DraftRoomPlayer[];
  /** Força do OpenSkill de cada confirmado. Fica no servidor. */
  skills: ReadonlyMap<string, { mu: number; sigma: number }>;
  viewerId: string;
  canManage: boolean;
};

export function buildDraftRoom({ draft, captains, players, skills, viewerId, canManage }: DraftRoomInput): DraftRoomView {
  const byId = new Map(players.map((p) => [p.id, p]));
  // Os times saem só dos capitães e da lista de escolhas, para tudo na tela
  // ser do mesmo instante.
  const idsOf = (t: Team) => [captains[t], ...draft.picks.filter((p) => p.team === t).map((p) => p.playerId)];
  const ids = { A: idsOf("A"), B: idsOf("B") };
  const taken = new Set([...ids.A, ...ids.B]);
  const available = players
    .filter((p) => !taken.has(p.id))
    .sort((a, b) => b.rp - a.rp || a.nickname.localeCompare(b.nickname) || (a.id < b.id ? -1 : 1));

  const engine = (id: string): EnginePlayer => {
    const p = byId.get(id);
    const skill = skills.get(id);
    if (!p || !skill) throw new Error("Jogador do draft fora do lobby.");
    return { id, mu: skill.mu, sigma: skill.sigma, roles: p.roles, played: p.played };
  };
  const state: DraftState = {
    teams: { A: ids.A.map(engine), B: ids.B.map(engine) },
    available: available.map((p) => engine(p.id)),
    // Sem ninguém disponível a vez não entra na conta.
    turn: draft.turn ?? "A",
  };

  const size = players.length / 2;
  const team = (t: Team): DraftRoomTeam => {
    const fit = fitRoles(state.teams[t]);
    const rated = ids[t].flatMap((id) => byId.get(id)?.rating?.avg ?? []);
    return {
      captainId: captains[t],
      playerIds: ids[t],
      assigned: Object.fromEntries(fit.assigned),
      covered: fit.covered,
      missing: fit.missing,
      unknown: fit.unknown,
      alerts: teamAlerts(fit, ids[t].length, size),
      rating: rated.length
        ? { avg: Math.round((rated.reduce((a, r) => a + r, 0) / rated.length) * 100) / 100, players: rated.length }
        : null,
    };
  };

  const complete = available.length === 0;
  const winA = draft.phase === "parity" ? null : projectWinA(state);
  const captainOf: Team | null = captains.A === viewerId ? "A" : captains.B === viewerId ? "B" : null;
  const canPick = draft.phase === "picking" && !complete && captainOf !== null && draft.turn === captainOf;

  const suggest = (): DraftRoomSuggestion[] => {
    const rival = state.teams[other(state.turn)];
    const has = fitRoles(rival).covered;
    return recommendPicks(state).map(({ playerId, win, newRoles, lowData, reason }) => ({
      playerId,
      win,
      newRoles,
      rivalRoles: fitRoles([...rival, engine(playerId)]).covered.filter((r) => !has.includes(r)),
      lowData,
      reason,
    }));
  };

  return {
    phase: draft.phase,
    round: draft.round,
    evenTeam: draft.evenTeam,
    chosen: draft.chosen,
    numbers: draft.numbers,
    myNumber: captainOf ? draft.myNumber : null,
    firstPick: draft.firstPick,
    turn: complete ? null : draft.turn,
    picks: draft.picks,
    totalPicks: players.length - 2,
    players: Object.fromEntries(byId),
    teams: { A: team("A"), B: team("B") },
    available: available.map((p) => p.id),
    forecast: winA === null ? null : { winA, level: balanceLevel(winA), final: complete },
    suggestions: canPick ? suggest() : null,
    viewer: {
      team: ids.A.includes(viewerId) ? "A" : ids.B.includes(viewerId) ? "B" : null,
      isCaptain: captainOf !== null,
      canChooseNumber: draft.phase === "parity" && captainOf !== null && !draft.chosen[captainOf],
      canPick,
      canResetParity: canManage && draft.phase !== "done" && draft.picks.length === 0,
      canConfirm: canManage && draft.phase === "done",
      canUndo: canManage,
    },
  };
}
