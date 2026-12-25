import type { AgendaLobby } from "@/lib/agenda-db";

export const LOBBY_LABEL: Record<string, string> = {
  open: "Lobby aberto",
  full: "Lobby cheio",
  balancing: "Montando times",
  veto: "Veto de mapas",
  live: "Em jogo",
  finished: "Encerrado",
};

const joinable = (l: AgendaLobby) => l.mine === null && (l.status === "open" || l.status === "full");

/** Estado real do lobby: quem já entrou e a fila, nunca os votos da agenda. */
export function LobbyState({ lobby: l }: { lobby: AgendaLobby }) {
  return (
    <span className="min-w-0">
      <strong>{LOBBY_LABEL[l.status] ?? "Lobby"}</strong> · {l.players}/{l.maxPlayers} no lobby
      {l.waiting > 0 && ` · ${l.waiting} na fila`}
    </span>
  );
}

/** Vagas de verdade, que só existem com o lobby aberto. */
export function lobbyPlaces(l: AgendaLobby): string {
  const free = l.maxPlayers - l.players;
  const parts = [`${l.players}/${l.maxPlayers} no lobby`];
  if (l.status === "open" && free > 0) parts.push(free === 1 ? "1 vaga livre" : `${free} vagas livres`);
  if (l.waiting > 0) parts.push(`${l.waiting} na fila`);
  return parts.join(" · ");
}

/** O que o jogador precisa saber ou fazer sobre a vaga dele. */
export function myPlaceText(l: AgendaLobby): string | null {
  if (l.mine === "in") return "Você está no lobby.";
  if (l.mine === "queue") return "Você está na fila de espera.";
  if (l.status === "open") return "Entre no lobby para disputar sua vaga.";
  if (l.status === "full") return "Sem vaga agora. Dá para entrar na fila de espera.";
  return null;
}

export const lobbyCta = (l: AgendaLobby) => (joinable(l) ? (l.status === "open" ? "Entrar no lobby" : "Entrar na fila de espera") : "Ver lobby");
