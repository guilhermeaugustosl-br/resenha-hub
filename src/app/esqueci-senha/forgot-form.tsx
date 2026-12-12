"use client";

import { useActionState } from "react";
import { requestPasswordReset } from "@/app/actions/password";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Field } from "@/components/ui";

export function ForgotForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(requestPasswordReset, {});
  if (state.ok) return <Alert kind="ok">{state.ok}</Alert>;
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      <Field label="E-mail" name="email" type="email" autoComplete="email" required error={state.fields?.email} />
      <Button disabled={pending}>{pending ? "Enviando…" : "Mandar link"}</Button>
    </form>
  );
}
