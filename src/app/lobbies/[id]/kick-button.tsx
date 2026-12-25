import { kickFromLobby } from "@/app/actions/lobbies";
import { Icon } from "@/components/icons";
import { ConfirmButton } from "./confirm-button";

/** "remover" com confirmação. Evita remover alguém sem querer ao mirar no botão de stats ao lado. */
export function KickButton({
  lobbyId,
  playerId,
  nickname,
  where,
}: {
  lobbyId: string;
  playerId: string;
  nickname: string;
  where: "lobby" | "fila";
}) {
  const label = where === "lobby" ? "da lobby" : "da fila";
  return (
    <ConfirmButton
      action={kickFromLobby}
      fields={{ id: lobbyId, playerId }}
      title={`Remover ${nickname}?`}
      text={`Tem certeza que deseja remover ${nickname} ${label}?${where === "lobby" ? " A vaga ficará disponível para outro jogador." : ""}`}
      yes="Sim, remover"
      pending="Removendo…"
      no="Cancelar"
      label={`Remover ${nickname} ${label}`}
      className="-my-2 -mr-1 flex size-11 shrink-0 items-center justify-center rounded-controle text-zinc-400 hover:bg-superficie-alta hover:text-ruim"
    >
      <Icon name="x" className="size-4" />
    </ConfirmButton>
  );
}
