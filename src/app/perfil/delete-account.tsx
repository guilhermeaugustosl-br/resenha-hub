"use client";

import { useActionState, useRef } from "react";
import { deleteMyAccount } from "@/app/actions/profile";
import type { FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Button, buttonClass } from "@/components/ui";

/** "Excluir minha conta": só apaga depois do "Sim, excluir" na janela de confirmação. */
export function DeleteAccount({ nickname }: { nickname: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action] = useActionState<FormState, FormData>(deleteMyAccount, {});
  return (
    <>
      <p className="text-sm text-zinc-300">
        Parou de jogar? Você pode apagar seu cadastro. As partidas que você jogou continuam no histórico.
      </p>
      <Button type="button" variant="perigo" onClick={() => dialog.current?.showModal()} className="mt-4">
        Excluir minha conta
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="excluir-conta"
        // Toque fora da caixa (no fundo escuro) cancela.
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="rh-pop m-auto w-[min(92vw,26rem)] rounded-cartao border border-zinc-700 bg-zinc-900 p-0 text-zinc-100 shadow-2xl backdrop:bg-black/70"
      >
        <form action={action} className="flex flex-col gap-4 p-6">
          <h2 id="excluir-conta" className="text-2xl font-bold">
            Excluir sua conta?
          </h2>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-zinc-300 marker:text-zinc-400">
            <li>Seu e-mail, senha, SteamID, foto e funções são apagados, e você sai do ranking.</li>
            <li>
              As partidas ficam no histórico com o nick <strong className="text-zinc-100">{nickname}</strong>. Se não
              quiser isso, troque o nick antes de excluir.
            </li>
            <li>Não dá para desfazer. Para voltar, só com um convite novo e começando do zero.</li>
          </ul>
          {state.error && <Alert kind="error">{state.error}</Alert>}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button type="button" variant="secundario" autoFocus onClick={() => dialog.current?.close()}>
              Cancelar
            </Button>
            <SubmitButton
              pending="Excluindo…"
              className={buttonClass("perigo")}
            >
              Sim, excluir
            </SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
