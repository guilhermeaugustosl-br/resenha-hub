"use client";

import { useActionState, useState } from "react";
import { checkInAll } from "@/app/actions/discipline";
import type { FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/submit-button";
import { buttonClass } from "@/components/ui";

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
          className={buttonClass("secundario")}
        >
          Confirmar todos que faltam ({n})
        </button>
      ) : (
        <form action={action} className="flex flex-col gap-2 rounded-controle border border-ok/50 p-3">
          <input type="hidden" name="id" value={lobbyId} />
          <p className="text-sm text-zinc-200">
            Confirmar a presença de {n === 1 ? "1 jogador" : `${n} jogadores`}: {pending.join(", ")}? Fica registrado
            que foi você.
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton
              pending="Confirmando…"
              className={buttonClass("confirmar")}
            >
              Sim, confirmar todos
            </SubmitButton>
            <button
              type="button"
              onClick={() => setAsking(false)}
              className={buttonClass("leve")}
            >
              Voltar
            </button>
          </div>
        </form>
      )}
      {state.error && (
        <p role="alert" className="mt-2 text-sm text-ruim">
          {state.error}
        </p>
      )}
      {state.ok && !state.error && <p className="mt-2 text-sm text-ok">{state.ok}</p>}
    </div>
  );
}
