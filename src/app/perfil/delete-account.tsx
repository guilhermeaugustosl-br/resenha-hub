"use client";

import { useActionState, useRef } from "react";
import { deleteMyAccount } from "@/app/actions/profile";
import type { FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/submit-button";
import { Alert } from "@/components/ui";

/** "Excluir minha conta": só apaga depois do "Sim, excluir" na janela de confirmação. */
export function DeleteAccount({ nickname }: { nickname: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action] = useActionState<FormState, FormData>(deleteMyAccount, {});
  return (
    <>
      <p className="text-sm text-zinc-400">
        Parou de jogar? Você pode apagar seu cadastro. As partidas que você jogou continuam no histórico.
      </p>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="mt-4 min-h-11 rounded-md border border-red-800 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/10"
      >
        Excluir minha conta
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="excluir-conta"
        // Toque fora da caixa (no fundo escuro) cancela.
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="rh-pop m-auto w-[min(92vw,26rem)] rounded-xl border border-red-900/70 bg-zinc-950 p-0 text-zinc-100 shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-[2px]"
      >
        <form action={action} className="flex flex-col gap-4 p-5">
          <h2 id="excluir-conta" className="font-display text-xl font-bold uppercase text-cream">
            Excluir sua conta?
          </h2>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-zinc-300 marker:text-red-400">
            <li>Seu e-mail, senha, SteamID, foto e funções são apagados, e você sai do ranking.</li>
            <li>
              As partidas ficam no histórico com o nick <strong className="text-zinc-100">{nickname}</strong>. Se não
              quiser isso, troque o nick antes de excluir.
            </li>
            <li>Não dá para desfazer. Para voltar, só com um convite novo e começando do zero.</li>
          </ul>
          {state.error && <Alert kind="error">{state.error}</Alert>}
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
              pending="Excluindo…"
              className="min-h-11 rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500"
            >
              Sim, excluir
            </SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
