/**
 * Textos dos avisos do sininho. Funções puras (sem banco) para testar fácil.
 * Horários sempre no fuso de Brasília.
 */
import { hoursLabel, reasonLabel } from "./discipline";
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
  | "penalty_revoked";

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

export function checkinText(lobbyId: string, dueAt: Date): NotificationText {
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

export function releasedText(lobbyId: string): NotificationText {
  return {
    kind: "match_released",
    title: "Partida liberada! Entre no servidor",
    body: "O servidor está carregando o mapa. Use o botão Conectar na página do lobby.",
    href: lobbyHref(lobbyId),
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

export function penaltyText(p: {
  kind: "warning" | "suspension";
  reason: keyof typeof reasonLabel;
  startsAt: Date;
  endsAt: Date | null;
  now: Date;
}): NotificationText {
  const why = reasonLabel[p.reason];
  if (p.kind === "warning") {
    return {
      kind: "penalty",
      title: "Você recebeu uma advertência",
      body: cut(`Motivo: ${why}. A próxima falta pode virar suspensão.`, 300),
      href: "/perfil",
    };
  }
  const hours = Math.round((p.endsAt!.getTime() - p.startsAt.getTime()) / 3_600_000);
  const later = p.startsAt.getTime() > p.now.getTime() + 60_000;
  return {
    kind: "penalty",
    title: cut(`Suspensão de ${hoursLabel(hours)}`, 120),
    body: cut(
      `Motivo: ${why}. ${later ? `Começa ${dayTimeBR.format(p.startsAt)} e vai` : "Vale"} até ${dayTimeBR.format(p.endsAt!)}. Enquanto isso você não entra em lobby.`,
      300,
    ),
    href: "/perfil",
  };
}

export function revokedText(): NotificationText {
  return {
    kind: "penalty_revoked",
    title: "Punição perdoada",
    body: "Uma punição sua foi retirada e não conta mais.",
    href: "/perfil",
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
