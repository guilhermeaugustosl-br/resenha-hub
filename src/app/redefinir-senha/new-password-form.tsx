"use client";

import { useActionState } from "react";
import { updatePassword } from "@/app/actions/password";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Field } from "@/components/ui";

export function NewPasswordForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(updatePassword, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      <Field label="Senha nova" name="password" type="password" autoComplete="new-password" required error={state.fields?.password} />
      <Field label="Repita a senha" name="confirm" type="password" autoComplete="new-password" required error={state.fields?.confirm} />
      <Button disabled={pending}>{pending ? "Salvando…" : "Salvar senha"}</Button>
    </form>
  );
}
