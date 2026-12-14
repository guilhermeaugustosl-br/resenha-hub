"use client";

import { useActionState, useState } from "react";
import { checkInAll } from "@/app/actions/discipline";
import type { FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/submit-button";

/**
 * "Confirmar todos" do organizador (RH-BL-3): pede confirmação na própria
 * tela (sem janela do navegador) e confirma quem falta numa ação só.
 */
export function CheckinAll({ lobbyId, pending }: { lobbyId: string; pending: string[] }) {
  const [state, action] = useActionState<FormState, FormData>(checkInAll, {});
  const [asking, setAsking] = useState(false);
  const n = pending.length;

  return (
    <div className="mt-3 border-t border-zinc-800 pt-3">
      {!asking ? (
        <button
          type="button"
          onClick={() => setAsking(true)}
          className="min-h-10 rounded-md border border-emerald-600/60 px-3 py-2 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/10"
        >
          Confirmar todos que faltam ({n})
        </button>
      ) : (
        <form action={action} className="flex flex-col gap-2 rounded-lg border border-emerald-700/50 bg-emerald-500/5 p-3">
          <input type="hidden" name="id" value={lobbyId} />
          <p className="text-sm text-zinc-200">
            Confirmar a presença de {n === 1 ? "1 jogador" : `${n} jogadores`}: {pending.join(", ")}? Fica registrado
            que foi você.
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton
              pending="Confirmando…"
              className="min-h-10 rounded-md bg-emerald-500 px-4 py-2 text-sm font-bold text-zinc-950 hover:bg-emerald-400"
            >
              Sim, confirmar todos
            </SubmitButton>
            <button
              type="button"
              onClick={() => setAsking(false)}
              className="min-h-10 rounded-md px-3 py-2 text-sm text-zinc-400 hover:text-zinc-200"
            >
              Voltar
            </button>
          </div>
        </form>
      )}
      {state.error && (
        <p role="alert" className="mt-2 text-sm text-red-400">
          {state.error}
        </p>
      )}
      {state.ok && !state.error && <p className="mt-2 text-sm text-emerald-300">{state.ok}</p>}
    </div>
  );
}
