/**
 * Textos dos avisos do sininho. Funções puras (sem banco) para testar fácil.
 * Horários sempre no fuso de Brasília.
 */
import { rpDiff } from "./balance";
import { COMMITMENT, lossOf, ratingPenalty } from "./commitment";
import { reasonLabel } from "./discipline";
import { AGENDA, dayLabel, hourLabel, type Slot } from "./agenda";
import { formatLabel } from "./format";

export type NotificationKind =
  | "lobby_open"
  | "lobby_cancelled"
  | "lobby_kicked"
  | "waitlist_promoted"
  | "checkin_started"
  | "teams_ready"
  | "match_released"
  | "match_finished"
  | "achievement"
  | "penalty"
  | "penalty_revoked"
  | "agenda_full"
  | "access_request";

export type NewNotification = {
  playerId: string;
  kind: NotificationKind;
  title: string;
  body?: string | null;
  href?: string | null;
};

/** Texto pronto, sem o destinatário. */
export type NotificationText = Omit<NewNotification, "playerId">;

/** Avisos lidos somem depois disso; não lidos também, para a tabela não crescer sem fim. */
export const KEEP_DAYS = 30;

export const kindIcon: Record<NotificationKind, string> = {
  lobby_open: "🎮",
  lobby_cancelled: "🚫",
  lobby_kicked: "🚪",
  waitlist_promoted: "⬆️",
  checkin_started: "⏰",
  teams_ready: "👥",
  match_released: "🚀",
  match_finished: "🏁",
  achievement: "🏆",
  penalty: "⚠️",
  penalty_revoked: "🤝",
  agenda_full: "📅",
  access_request: "🙋",
};

const timeBR = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});
const dayTimeBR = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const lobbyHref = (lobbyId: string) => `/lobbies/${lobbyId}`;

export function lobbyOpenText(v: {
  lobbyId: string;
  creator: string;
  format: "bo1" | "bo3";
  scheduledAt: Date | null;
}): NotificationText {
  const when = v.scheduledAt ? ` para ${dayTimeBR.format(v.scheduledAt)}` : "";
  return {
    kind: "lobby_open",
    title: cut(`Lobby ${formatLabel[v.format]} aberto${when}`, 120),
    body: cut(`${v.creator} abriu um lobby. Entre antes que lote!`, 300),
    href: lobbyHref(v.lobbyId),
  };
}

/** Para quem não estava na partida: vai ter outra, dá para entrar na fila. */
export function rematchOpenText(v: { lobbyId: string; creator: string }): NotificationText {
  return {
    kind: "lobby_open",
    title: "Vai ter mais uma!",
    body: cut(`${v.creator} chamou os mesmos jogadores para outra partida. Entre na fila: quem não confirmar libera a vaga.`, 300),
    href: lobbyHref(v.lobbyId),
  };
}

export function lobbyCancelledText(lobbyId: string): NotificationText {
  return {
    kind: "lobby_cancelled",
    title: "Lobby cancelado",
    body: "O organizador cancelou um lobby em que você estava.",
    href: lobbyHref(lobbyId),
  };
}

export function kickedText(lobbyId: string): NotificationText {
  return {
    kind: "lobby_kicked",
    title: "Você foi tirado do lobby",
    body: "O organizador tirou você da lista. Fale com ele se foi engano.",
    href: lobbyHref(lobbyId),
  };
}

export function promotedText(lobbyId: string): NotificationText {
  return {
    kind: "waitlist_promoted",
    title: "Abriu vaga: você saiu da fila",
    body: "Alguém saiu e você agora está entre os confirmados do lobby.",
    href: lobbyHref(lobbyId),
  };
}

export function checkinText(lobbyId: string, dueAt: Date, rematch = false): NotificationText {
  if (rematch)
    return {
      kind: "checkin_started",
      title: "Bora mais uma? Confirme presença",
      body: `Clique em "Estou pronto" até ${timeBR.format(dueAt)}. Se não for jogar, saia do lobby para liberar a vaga (sem falta).`,
      href: lobbyHref(lobbyId),
    };
  return {
    kind: "checkin_started",
    title: "Lobby lotado: confirme presença",
    body: `Clique em "Estou pronto" até ${timeBR.format(dueAt)}, senão você sai e leva falta.`,
    href: lobbyHref(lobbyId),
  };
}

export function teamsReadyText(lobbyId: string, captain: boolean): NotificationText {
  return {
    kind: "teams_ready",
    title: captain ? "Times fechados: você é capitão" : "Times fechados",
    body: captain
      ? "O veto de mapas começou. Fique de olho: você escolhe pelo seu time."
      : "O veto de mapas começou. Veja seu time e os mapas.",
    href: lobbyHref(lobbyId),
  };
}

export function releasedText(matchId: string): NotificationText {
  return {
    kind: "match_released",
    title: "Partida liberada! Entre no servidor",
    body: "Abra a página da partida e toque em PARTIDA LIBERADA: o CS2 abre já conectando.",
    href: `/partidas/${matchId}`,
  };
}

export function finishedText(matchId: string, won: boolean): NotificationText {
  return {
    kind: "match_finished",
    title: won ? "Vitória! Partida encerrada" : "Derrota. Partida encerrada",
    body: "Placar, rating e estatísticas já estão na página da partida.",
    href: `/partidas/${matchId}`,
  };
}

export function achievementText(a: { title: string; description: string; icon: string }): NotificationText {
  return {
    kind: "achievement",
    title: cut(`Conquista nova: ${a.icon} ${a.title}`, 120),
    body: cut(a.description, 300),
    href: "/conquistas",
  };
}

/** Falta registrada: quanto caiu o comprometimento e como recuperar. */
export function faltaText(p: { reason: "no_show" | "abandon"; score: number }): NotificationText {
  const loss = lossOf(p.reason);
  const desconto = ratingPenalty(p.score);
  return {
    kind: "penalty",
    title: `Comprometimento −${loss}`,
    body: cut(
      `Motivo: ${reasonLabel[p.reason]}. Seu Nível de Comprometimento agora é ${p.score}` +
        (desconto > 0 ? ` (−${rpDiff(desconto)} RP)` : "") +
        `. Cada partida jogada até o fim devolve ${COMMITMENT.recoverPerMatch} pontos.`,
      300,
    ),
    href: "/perfil",
  };
}

export function faltaAnuladaText(score: number): NotificationText {
  return {
    kind: "penalty_revoked",
    title: "Falta anulada",
    body: `Um organizador anulou uma falta sua. Seu Nível de Comprometimento agora é ${score}.`,
    href: "/perfil",
  };
}

/** Para admins: alguém usou o "Pedir acesso". O recado e o e-mail só aparecem na página. */
export function accessRequestText(nickname: string): NotificationText {
  return {
    kind: "access_request",
    title: cut(`${nickname} pediu acesso`, 120),
    body: "Veja o pedido e aprove ou recuse.",
    href: "/admin/pedidos",
  };
}

/** "agora", "há 5 min", "há 2 h", "ontem", "há 3 dias". */
export function timeAgo(date: Date, now = new Date()): string {
  const s = Math.max(0, Math.round((now.getTime() - date.getTime()) / 1000));
  if (s < 60) return "agora";
  const m = Math.floor(s / 60);
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "ontem" : `há ${d} dias`;
}

/** Link de um horário da agenda. Também identifica o aviso daquele horário, para não repetir. */
export const agendaSlotHref = (slot: Slot) => `/agenda?dia=${slot.day}#${hourLabel(slot.hour)}`;

/** Para organizadores: um horário da agenda bateu o mínimo. */
export function agendaFullText(slot: Slot, count: number, now: Date = new Date()): NotificationText {
  const h = hourLabel(slot.hour);
  return {
    kind: "agenda_full",
    title: cut(`Bateu ${count} às ${h} (${dayLabel(slot.day, now)})`, 120),
    body: cut(`A agenda chegou a ${AGENDA.minPlayers} para as ${h}. Bora abrir o lobby?`, 300),
    href: agendaSlotHref(slot),
  };
}

/** Para quem marcou o horário na agenda: o lobby saiu, entre para garantir a vaga. */
export function agendaLobbyText(v: { lobbyId: string; slot: Slot; format: "bo1" | "bo3" }, now: Date = new Date()): NotificationText {
  const h = hourLabel(v.slot.hour);
  // Dá para marcar com dias de antecedência: fora de hoje, o aviso precisa dizer o dia.
  const day = dayLabel(v.slot.day, now);
  const when = day === "hoje" ? h : `${h} (${day})`;
  return {
    kind: "lobby_open",
    title: cut(`Lobby ${formatLabel[v.format]} das ${when} aberto!`, 120),
    body: cut(`Você marcou ${h} na agenda. Marcar não garante vaga: entre no lobby para garantir a sua.`, 300),
    href: lobbyHref(v.lobbyId),
  };
}

/** Saiu da partida por não entrar no servidor a tempo (arrival.ts). */
export function arrivalKickText(matchId: string): NotificationText {
  return {
    kind: "lobby_kicked",
    title: "Você saiu da partida",
    body: "Você não entrou no servidor em 10 minutos e a vaga foi aberta para outra pessoa completar.",
    href: `/partidas/${matchId}`,
  };
}

/** Capitão ou admin pediu complete: quem clicar primeiro em Completar entra. */
export function completeCallText(matchId: string): NotificationText {
  return {
    kind: "lobby_open",
    title: "Vaga para completar",
    body: "Falta um jogador na partida. Quem clicar primeiro em Completar entra no time.",
    href: `/partidas/${matchId}`,
  };
}
