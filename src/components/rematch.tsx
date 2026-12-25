"use client";

import { useActionState } from "react";
import { startRematch } from "@/app/actions/lobbies";
import type { FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/submit-button";
import { ButtonLink, buttonClass } from "@/components/ui";

/** "Bora mais uma": organizador chama outra com os mesmos; os demais veem o link. */
export function Rematch({
  lobbyId,
  nextLobbyId,
  canStart,
}: {
  lobbyId: string;
  nextLobbyId: string | null;
  canStart: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(startRematch, {});
  if (!nextLobbyId && !canStart) return null;
  return (
    <section className="painel flex flex-col gap-4 border-amber-700 p-4 sm:flex-row sm:items-center sm:p-6">
      <div className="min-w-0 flex-1">
        <h2 className="section-title text-xl">{nextLobbyId ? "Vai ter mais uma!" : "Bora mais uma?"}</h2>
        <p className="mt-1 text-sm text-zinc-300">
          {nextLobbyId
            ? "O próximo lobby já está aberto com a galera desta partida. Confirme presença ou entre na fila."
            : "Abre um lobby com os mesmos jogadores e a mesma fila. Cada um só confirma presença, e quem não confirmar libera a vaga sem levar falta."}
        </p>
        {state.error && (
          <p role="alert" className="mt-2 text-sm text-ruim">
            {state.error}
          </p>
        )}
      </div>
      {nextLobbyId ? (
        <ButtonLink href={`/lobbies/${nextLobbyId}`}>Ir para o lobby</ButtonLink>
      ) : (
        <form action={action} className="flex">
          <input type="hidden" name="id" value={lobbyId} />
          <SubmitButton
            pending="Chamando…"
            className={`w-full ${buttonClass()}`}
          >
            Bora mais uma
          </SubmitButton>
        </form>
      )}
    </section>
  );
}
