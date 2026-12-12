"use client";

import { useActionState } from "react";
import { updateServerSecrets } from "@/app/actions/servers";
import type { FormState } from "@/app/actions/types";

export function SecretsForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    updateServerSecrets,
    {},
  );
  const input =
    "rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm";
  return (
    <details className="w-full text-sm">
      <summary className="cursor-pointer text-zinc-400 hover:text-white">
        Senhas e RCON
      </summary>
      <form action={action} className="mt-3 flex flex-col gap-2">
        <input type="hidden" name="id" value={id} />
        <label className="flex flex-col gap-1">
          <span className="text-zinc-400">
            Senha RCON (para o site carregar as partidas)
          </span>
          <input
            name="rcon"
            type="password"
            autoComplete="off"
            className={input}
            placeholder="em branco = manter"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-zinc-400">Senha do servidor (sv_password)</span>
          <input
            name="password"
            type="password"
            autoComplete="off"
            className={input}
            placeholder="em branco = manter"
          />
        </label>
        <label className="flex items-center gap-2 text-zinc-400">
          <input type="checkbox" name="clearPassword" /> Remover a senha do
          servidor
        </label>
        <div className="flex items-center gap-3">
          <button
            disabled={pending}
            className="rounded-md border border-zinc-700 px-3 py-1.5 btn bg-zinc-900/40 hover:border-amber-500 hover:text-amber-300 disabled:opacity-50"
          >
            {pending ? "Salvando…" : "Salvar"}
          </button>
          {state.error && <span className="text-red-400">{state.error}</span>}
          {state.ok && <span className="text-emerald-400">{state.ok}</span>}
        </div>
      </form>
    </details>
  );
}
