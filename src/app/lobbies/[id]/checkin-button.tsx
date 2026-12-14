"use client";

import { useActionState } from "react";
import { checkIn } from "@/app/actions/discipline";
import type { FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/submit-button";

/** Botão "Estou pronto" com aviso quando o check-in não passa. */
export function CheckinButton({ lobbyId }: { lobbyId: string }) {
  const [state, action] = useActionState<FormState, FormData>(checkIn, {});
  return (
    <form action={action}>
      <input type="hidden" name="id" value={lobbyId} />
      <SubmitButton
        pending="Confirmando…"
        className="w-full rounded-md bg-emerald-500 px-4 py-3 text-lg font-bold text-zinc-950 hover:bg-emerald-400 sm:w-auto"
      >
        Estou pronto
      </SubmitButton>
      {state.error && (
        <p role="alert" className="mt-2 text-sm text-red-400">
          {state.error}
        </p>
      )}
    </form>
  );
}
