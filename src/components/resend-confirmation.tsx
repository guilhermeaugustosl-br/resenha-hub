"use client";

import { useActionState } from "react";
import { resendConfirmation } from "@/app/actions/auth";
import type { FormState } from "@/app/actions/types";
import { SpamNote } from "@/components/spam-note";
import { Alert, Button, Field } from "@/components/ui";

/**
 * Botão "Reenviar e-mail de confirmação". Com `email`, manda para ele direto
 * (campo escondido); sem, pede o e-mail.
 */
export function ResendConfirmation({ email, label = "Reenviar e-mail de confirmação" }: { email?: string; label?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(resendConfirmation, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      {state.ok && <Alert kind="ok">{state.ok}</Alert>}
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {email ? (
        <input type="hidden" name="email" value={email} />
      ) : (
        <Field label="E-mail do cadastro" name="email" type="email" autoComplete="email" required error={state.fields?.email} />
      )}
      <SpamNote />
      <Button variant="secundario" disabled={pending}>
        {pending ? "Enviando…" : label}
      </Button>
    </form>
  );
}
