"use client";

import { useRef } from "react";
import { kickFromLobby } from "@/app/actions/lobbies";
import { Icon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { buttonClass } from "@/components/ui";

/**
 * "remover" com confirmação: abre uma janela por cima da página (o resto fica
 * escurecido) e só remove o jogador depois do "Sim, remover". Evita remover alguém
 * sem querer ao mirar no botão de stats ao lado.
 */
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
  const dialog = useRef<HTMLDialogElement>(null);
  const label = where === "lobby" ? "da lobby" : "da fila";
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="-my-2 -mr-1 flex size-11 shrink-0 items-center justify-center rounded-controle text-zinc-400 hover:bg-superficie-alta hover:text-ruim"
        aria-label={`Remover ${nickname} ${label}`}
      >
        <Icon name="x" className="size-4" />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`kick-${playerId}`}
        // Toque fora da caixa (no fundo escuro) cancela.
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="rh-pop m-auto w-[min(92vw,22rem)] rounded-cartao border border-zinc-700 bg-zinc-950 p-0 text-zinc-100 shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-[2px]"
      >
        <form action={kickFromLobby} className="flex flex-col gap-4 p-5">
          <input type="hidden" name="id" value={lobbyId} />
          <input type="hidden" name="playerId" value={playerId} />
          <h2 id={`kick-${playerId}`} className="font-display text-xl font-bold uppercase text-cream">
            Remover {nickname}?
          </h2>
          <p className="text-sm text-zinc-400">
            Tem certeza que deseja remover {nickname} {label}?
            {where === "lobby" ? " A vaga ficará disponível para outro jogador." : ""}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              autoFocus
              onClick={() => dialog.current?.close()}
              className={buttonClass("secundario")}
            >
              Cancelar
            </button>
            <SubmitButton
              pending="Removendo…"
              className={buttonClass("perigo")}
            >
              Sim, remover
            </SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
