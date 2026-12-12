"use client";

import { useActionState, useState } from "react";
import { loadOnServer } from "@/app/actions/matchzy";
import type { FormState } from "@/app/actions/types";

export function ServerLoad({
  lobbyId,
  loadedAt,
  lastEvent,
}: {
  lobbyId: string;
  loadedAt: string | null;
  /** Hora (BRT) do último evento que o servidor mandou para o site. */
  lastEvent: string | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    loadOnServer,
    {},
  );
  const [copied, setCopied] = useState(false);
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-sky-800/70 bg-sky-500/5 p-4">
      <div>
        <h2 className="section-title">Servidor (MatchZy)</h2>
        <p className="text-sm text-zinc-400">
          <strong className="text-zinc-200">Partida liberada</strong> carrega
          times e mapas no servidor, troca para o mapa certo, dá 30 s de
          aquecimento e começa o round faca.{" "}
          <strong className="text-zinc-200">Só carregar</strong> deixa no
          aquecimento até todo mundo dar .ready. Quem não está na partida é
          barrado, e placar e stats voltam para o site sozinhos.
        </p>
      </div>
      <form action={action} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="id" value={lobbyId} />
        <button
          name="mode"
          value="release"
          disabled={pending}
          className="rounded-md bg-emerald-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          {pending ? "Enviando…" : "Partida liberada"}
        </button>
        <button
          name="mode"
          value="load"
          disabled={pending}
          className="rounded-md border border-sky-700 px-4 py-2 text-sm font-semibold text-sky-300 hover:bg-sky-500/10 disabled:opacity-50"
        >
          {loadedAt ? "Só carregar de novo" : "Só carregar"}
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
      {loadedAt && (
        <p className="text-xs text-zinc-400">
          {lastEvent
            ? `Servidor conectado ao site: último aviso às ${lastEvent}.`
            : "O servidor ainda não mandou nenhum aviso. Se a partida já começou, o placar pode ser salvo à mão aqui embaixo."}
        </p>
      )}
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
