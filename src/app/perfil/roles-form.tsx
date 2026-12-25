"use client";

import { startTransition, useActionState, useState } from "react";
import { updateCsRoles } from "@/app/actions/profile";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Select } from "@/components/ui";
import { CS_ROLES, type PlayerRoles } from "@/lib/cs-roles";

/**
 * "Minhas funções": principal (uma) e secundária (opcional, diferente da
 * principal). Preferência declarada: ajuda os capitães, não trava nada.
 */
export function RolesForm({ roles }: { roles: PlayerRoles }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateCsRoles, {});
  const [main, setMain] = useState<string>(roles.main ?? "");
  const [alt, setAlt] = useState<string>(roles.alt ?? "");
  const altError = state.fields?.alt;

  return (
    <form
      // Envio manual: o reset automático do <form action> desmarcaria as
      // opções controladas e a próxima troca mandaria a função antiga.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="flex flex-col gap-4"
    >
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="ok">{state.ok}</Alert>}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-zinc-100">Função principal</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {CS_ROLES.map((r) => (
            <label
              key={r.key}
              className="flex min-h-11 cursor-pointer items-start gap-3 rounded-controle border border-zinc-700 bg-zinc-900 p-3 text-sm hover:border-linha-campo has-[:checked]:border-amber-500 has-[:checked]:bg-amber-500/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-amber-400"
            >
              <input
                type="radio"
                name="main"
                value={r.key}
                checked={main === r.key}
                onChange={() => {
                  setMain(r.key);
                  if (alt === r.key) setAlt("");
                }}
                className="size-5 shrink-0 accent-amber-500"
              />
              <span>
                <strong className="block text-zinc-100">{r.label}</strong>
                <span className="text-meta text-zinc-400">{r.description}</span>
              </span>
            </label>
          ))}
        </div>
        {main && (
          <Button
            type="button"
            variant="leve"
            onClick={() => {
              setMain("");
              setAlt("");
            }}
            className="self-start"
          >
            Limpar minhas funções
          </Button>
        )}
        {!main && <input type="hidden" name="main" value="" />}
      </fieldset>

      <Select
        label="Função secundária"
        // Alvo do tour (src/lib/tours.ts).
        id="f-alt"
        name="alt"
        value={alt}
        onChange={(e) => setAlt(e.target.value)}
        disabled={!main}
        error={altError}
        hint={main ? "Pode deixar vazia." : "Escolha a principal primeiro."}
      >
        <option value="">Nenhuma</option>
        {CS_ROLES.filter((r) => r.key !== main).map((r) => (
          <option key={r.key} value={r.key}>
            {r.label} — {r.description}
          </option>
        ))}
      </Select>
      {!main && <input type="hidden" name="alt" value="" />}

      <p className="text-sm text-zinc-300">
        É uma preferência sua, não uma posição obrigatória. Aparece no lobby, na montagem dos times e no draft para
        ajudar os capitães; ninguém além de você consegue mudar.
      </p>
      <Button disabled={pending}>{pending ? "Salvando…" : "Salvar funções"}</Button>
    </form>
  );
}
