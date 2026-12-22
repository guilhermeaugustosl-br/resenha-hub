"use client";

import Link from "next/link";
import { useActionState } from "react";
import { startRematch } from "@/app/actions/lobbies";
import type { FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/submit-button";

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
    <section className="flex flex-col gap-3 rounded-xl border border-amber-700/60 bg-amber-500/5 p-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <h2 className="section-title text-lg">{nextLobbyId ? "Vai ter mais uma!" : "Bora mais uma?"}</h2>
        <p className="text-sm text-zinc-400">
          {nextLobbyId
            ? "O próximo lobby já está aberto com a galera desta partida. Confirme presença ou entre na fila."
            : "Abre um lobby com os mesmos jogadores e a mesma fila. Cada um só confirma presença, e quem não confirmar libera a vaga sem levar falta."}
        </p>
        {state.error && (
          <p role="alert" className="mt-2 text-sm text-red-400">
            {state.error}
          </p>
        )}
      </div>
      {nextLobbyId ? (
        <Link
          href={`/lobbies/${nextLobbyId}`}
          className="btn btn-glow flex min-h-11 items-center justify-center rounded-md bg-amber-500 px-5 text-zinc-950 hover:bg-amber-400"
        >
          Ir para o lobby
        </Link>
      ) : (
        <form action={action} className="flex">
          <input type="hidden" name="id" value={lobbyId} />
          <SubmitButton
            pending="Chamando…"
            className="btn btn-glow min-h-11 w-full rounded-md bg-amber-500 px-5 text-zinc-950 hover:bg-amber-400"
          >
            Bora mais uma
          </SubmitButton>
        </form>
      )}
    </section>
  );
}
