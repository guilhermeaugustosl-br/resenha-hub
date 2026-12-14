/** Regras de lobby sem banco, para testar isoladamente. */

export type LobbyStatus = "open" | "full" | "balancing" | "veto" | "live" | "finished" | "cancelled";

export const statusLabel: Record<LobbyStatus, string> = {
  open: "Aberto",
  full: "Lotado",
  balancing: "Montando times",
  veto: "Veto de mapas",
  live: "Em jogo",
  finished: "Encerrado",
  cancelled: "Cancelado",
};

/** Dá para entrar ou sair? Só antes do balanceamento começar. */
/**
 * Sem SteamID64 no perfil o servidor (MatchZy) barra o jogador e a partida nem
 * libera ("Falta SteamID no perfil de: ..."). Por isso só entra no lobby, ou na
 * fila, quem já tem o SteamID cadastrado.
 */
export function canJoinLobby(player: { steamId64: string | null }): boolean {
  return Boolean(player.steamId64);
}

export const STEAM_REQUIRED_MSG =
  "Para entrar no lobby você precisa colocar seu SteamID64 no perfil. Sem ele o servidor te barra e a partida não começa.";

export function rosterIsEditable(status: LobbyStatus): boolean {
  return status === "open" || status === "full";
}

/** Quem entra agora: vaga confirmada ou lista de espera, e o novo status. */
export function placeJoin(confirmed: number, max: number): { waitlist: boolean; status: "open" | "full" } {
  if (confirmed >= max) return { waitlist: true, status: "full" };
  return { waitlist: false, status: confirmed + 1 >= max ? "full" : "open" };
}

/**
 * Depois que alguém sai: se era confirmado e há fila, o primeiro da fila sobe.
 * Retorna o id promovido (se houver) e o novo status.
 */
export function afterLeave(
  leftWasConfirmed: boolean,
  confirmedBefore: number,
  waitlistInOrder: string[],
  max: number,
): { promote: string | null; status: "open" | "full" } {
  let confirmed = leftWasConfirmed ? confirmedBefore - 1 : confirmedBefore;
  let promote: string | null = null;
  if (leftWasConfirmed && waitlistInOrder.length > 0 && confirmed < max) {
    promote = waitlistInOrder[0];
    confirmed += 1;
  }
  return { promote, status: confirmed >= max ? "full" : "open" };
}

/** Separa confirmados e fila, na ordem de chegada. */
export function splitRoster<T extends { waitlist: boolean; joinedAt: Date }>(rows: T[]) {
  const sorted = [...rows].sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime());
  return { confirmed: sorted.filter((r) => !r.waitlist), waitlist: sorted.filter((r) => r.waitlist) };
}

/**
 * Converte o valor de <input type="datetime-local"> (horário de Brasília) em Date.
 * O Brasil não tem horário de verão desde 2019: UTC-3 fixo.
 */
export function parseBrasiliaLocal(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const d = new Date(`${value}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}
