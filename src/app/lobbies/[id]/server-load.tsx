"use client";

import { useActionState, useState } from "react";
import { loadOnServer } from "@/app/actions/matchzy";
import type { FormState } from "@/app/actions/types";

export function ServerLoad({
  lobbyId,
  loadedAt,
}: {
  lobbyId: string;
  loadedAt: string | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    loadOnServer,
    {},
  );
  const [copied, setCopied] = useState(false);
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-sky-800/70 bg-sky-500/5 p-4">
      <div>
        <h2 className="font-semibold">Servidor (MatchZy)</h2>
        <p className="text-sm text-zinc-400">
          Carrega times, mapas e lados no servidor. Quem não está na partida é
          barrado, e o placar e as stats voltam para o site sozinhos no fim de
          cada mapa.
        </p>
      </div>
      <form action={action} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="id" value={lobbyId} />
        <button
          disabled={pending}
          className="rounded-md bg-sky-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-sky-400 disabled:opacity-50"
        >
          {pending
            ? "Enviando…"
            : loadedAt
              ? "Carregar de novo"
              : "Carregar no servidor"}
        </button>
        {loadedAt && !state.ok && !state.error && (
          <span className="text-sm text-zinc-400">Já enviada ao servidor.</span>
        )}
        {state.ok && (
          <span className="text-sm text-emerald-400">{state.ok}</span>
        )}
        {state.error && (
          <span className="text-sm text-red-400">{state.error}</span>
        )}
      </form>
      {state.command && (
        <div className="flex flex-col gap-2">
          <code className="block overflow-x-auto rounded-md bg-zinc-950 px-3 py-2 text-xs text-zinc-300">
            {state.command}
          </code>
          <button
            type="button"
            className="self-start text-xs font-semibold text-sky-400 hover:text-sky-300"
            onClick={async () => {
              await navigator.clipboard.writeText(state.command!);
              setCopied(true);
            }}
          >
            {copied ? "Copiado!" : "Copiar comando"}
          </button>
        </div>
      )}
    </section>
  );
}
