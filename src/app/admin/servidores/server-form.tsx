"use client";

import { useActionState } from "react";
import { createServer } from "@/app/actions/servers";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Field } from "@/components/ui";

export function ServerForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(
    createServer,
    {},
  );
  const f = state.fields ?? {};
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="ok">{state.ok}</Alert>}
      <Field
        label="Nome"
        name="name"
        placeholder="Resenha #1"
        required
        error={f.name}
      />
      <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
        <Field
          label="IP ou domínio"
          name="host"
          placeholder="123.45.67.89"
          required
          error={f.host}
        />
        <Field
          label="Porta"
          name="port"
          type="number"
          defaultValue={27015}
          required
          error={f.port}
        />
      </div>
      <Field
        label="Senha do servidor (sv_password)"
        name="password"
        type="password"
        autoComplete="off"
        error={f.password}
        hint="Opcional. Não é a senha RCON."
      />
      <Button disabled={pending} className="self-start">
        {pending ? "Salvando…" : "Cadastrar"}
      </Button>
    </form>
  );
}
