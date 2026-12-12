"use client";

import { useActionState } from "react";
import { login } from "@/app/actions/auth";
import { keepValues } from "@/components/keep-form";
import { ResendConfirmation } from "@/components/resend-confirmation";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Field } from "@/components/ui";

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(
    login,
    {},
  );
  return (
    <div className="flex flex-col gap-4">
      <form
        action={action}
        onSubmit={keepValues(action)}
        className="flex flex-col gap-4"
      >
        {state.error && <Alert kind="error">{state.error}</Alert>}
        <Field
          label="E-mail"
          name="email"
          type="email"
          autoComplete="email"
          required
          error={state.fields?.email}
        />
        <Field
          label="Senha"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          error={state.fields?.password}
        />
        <Button disabled={pending}>{pending ? "Entrando…" : "Entrar"}</Button>
      </form>
      {state.pendingEmail && <ResendConfirmation email={state.pendingEmail} />}
    </div>
  );
}
