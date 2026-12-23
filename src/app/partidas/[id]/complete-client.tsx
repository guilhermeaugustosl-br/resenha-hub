"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { fillComplete, requestComplete } from "@/app/actions/complete";
import type { FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/submit-button";

/** Capitão ou admin: abre a vaga de quem não está no servidor. */
export function RequestCompleteButton({ matchId, playerId }: { matchId: string; playerId: string }) {
  const [state, action] = useActionState<FormState, FormData>(requestComplete, {});
  return (
    <form action={action} className="flex flex-col items-end">
      <input type="hidden" name="matchId" value={matchId} />
      <input type="hidden" name="playerId" value={playerId} />
      <SubmitButton
        pending="Pedindo…"
        className="min-h-9 rounded-md border border-amber-600/70 px-2.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/10"
      >
        Pedir complete
      </SubmitButton>
      {state.error && (
        <span role="alert" className="mt-1 text-xs text-red-400">
          {state.error}
        </span>
      )}
    </form>
  );
}

/** Quem não está na partida: entra no lugar de quem saiu. */
export function FillCompleteButton({ substitutionId, label }: { substitutionId: string; label: string }) {
  const router = useRouter();
  const [state, action] = useActionState<FormState, FormData>(fillComplete, {});
  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state.ok, router]);
  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="substitutionId" value={substitutionId} />
      <SubmitButton
        pending="Entrando…"
        className="btn btn-glow min-h-11 rounded-md bg-amber-500 px-5 text-zinc-950 hover:bg-amber-400"
      >
        {label}
      </SubmitButton>
      {state.error && (
        <span role="alert" className="text-sm text-red-400">
          {state.error}
        </span>
      )}
    </form>
  );
}
