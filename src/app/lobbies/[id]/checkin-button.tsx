"use client";

import { useActionState } from "react";
import { checkIn } from "@/app/actions/discipline";
import type { FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/submit-button";
import { buttonClass } from "@/components/ui";

/** Botão "Estou pronto" com aviso quando o check-in não passa. */
export function CheckinButton({ lobbyId }: { lobbyId: string }) {
  const [state, action] = useActionState<FormState, FormData>(checkIn, {});
  return (
    <form action={action}>
      <input type="hidden" name="id" value={lobbyId} />
      <SubmitButton
        pending="Confirmando…"
        className={`${buttonClass("confirmar", "lg")} w-full sm:w-auto`}
      >
        Estou pronto
      </SubmitButton>
      {state.error && (
        <p role="alert" className="mt-2 text-sm text-ruim">
          {state.error}
        </p>
      )}
    </form>
  );
}
