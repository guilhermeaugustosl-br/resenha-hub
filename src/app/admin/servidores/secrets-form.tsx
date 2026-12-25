"use client";

import { useActionState } from "react";
import { updateServerSecrets } from "@/app/actions/servers";
import { Icon } from "@/components/icons";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Check, Field } from "@/components/ui";

export function SecretsForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    updateServerSecrets,
    {},
  );
  return (
    <details className="group/senhas w-full">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 text-sm font-medium text-zinc-300 hover:text-amber-300 [&::-webkit-details-marker]:hidden">
        <Icon name="seta" className="size-4 transition-transform group-open/senhas:rotate-90 motion-reduce:transition-none" />
        Senhas e RCON
      </summary>
      <form action={action} className="mt-2 mb-2 flex flex-col gap-4">
        <input type="hidden" name="id" value={id} />
        <Field
          label="Senha RCON (para o site carregar as partidas)"
          id={`rcon-${id}`}
          name="rcon"
          type="password"
          autoComplete="off"
          hint="Em branco, fica a senha de hoje."
        />
        <Field
          label="Senha do servidor (sv_password)"
          id={`sv-password-${id}`}
          name="password"
          type="password"
          autoComplete="off"
          hint="Em branco, fica a senha de hoje."
        />
        <Check name="clearPassword" label="Remover a senha do servidor" />
        {state.error && <Alert kind="error">{state.error}</Alert>}
        {state.ok && <Alert kind="ok">{state.ok}</Alert>}
        <Button disabled={pending} className="self-start">
          {pending ? "Salvando…" : "Salvar"}
        </Button>
      </form>
    </details>
  );
}
