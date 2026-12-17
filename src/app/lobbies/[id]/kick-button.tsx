"use client";

import { useRef } from "react";
import { kickFromLobby } from "@/app/actions/lobbies";
import { SubmitButton } from "@/components/submit-button";

/**
 * "tirar" com confirmação: abre uma janela por cima da página (o resto fica
 * escurecido) e só tira o jogador depois do "Sim, tirar". Evita tirar alguém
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
  const label = where === "lobby" ? "do lobby" : "da fila";
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="-my-2 -mr-2 ml-1 min-h-10 rounded px-2 text-xs text-zinc-400 hover:text-red-400"
        aria-label={`Tirar ${nickname} ${label}`}
      >
        tirar
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`kick-${playerId}`}
        // Toque fora da caixa (no fundo escuro) cancela.
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="rh-pop m-auto w-[min(92vw,22rem)] rounded-xl border border-red-900/70 bg-zinc-950 p-0 text-zinc-100 shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-[2px]"
      >
        <form action={kickFromLobby} className="flex flex-col gap-4 p-5">
          <input type="hidden" name="id" value={lobbyId} />
          <input type="hidden" name="playerId" value={playerId} />
          <h2 id={`kick-${playerId}`} className="font-display text-xl font-bold uppercase text-cream">
            Tirar {nickname}?
          </h2>
          <p className="text-sm text-zinc-400">
            {nickname} sai {label} agora{where === "lobby" ? " e a vaga fica livre para a fila" : ""}. Se foi sem
            querer, a pessoa pode entrar de novo.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              autoFocus
              onClick={() => dialog.current?.close()}
              className="min-h-11 rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-200 hover:border-zinc-500"
            >
              Cancelar
            </button>
            <SubmitButton
              pending="Tirando…"
              className="min-h-11 rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500"
            >
              Sim, tirar
            </SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
