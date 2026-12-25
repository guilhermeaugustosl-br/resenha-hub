"use client";

import { useActionState } from "react";
import { requestPasswordReset } from "@/app/actions/password";
import type { FormState } from "@/app/actions/types";
import { SpamNote } from "@/components/spam-note";
import { Alert, Button, Field } from "@/components/ui";

export function ForgotForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(requestPasswordReset, {});
  if (state.ok)
    return (
      <div className="flex flex-col gap-3">
        <Alert kind="ok">{state.ok}</Alert>
        <SpamNote />
      </div>
    );
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      <Field label="E-mail" name="email" type="email" autoComplete="email" required error={state.fields?.email} />
      <SpamNote />
      <Button disabled={pending}>{pending ? "Enviando…" : "Mandar link"}</Button>
    </form>
  );
}
