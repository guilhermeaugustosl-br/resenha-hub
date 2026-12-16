"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { releaseMatch, resendToServer } from "@/app/actions/matchzy";
import type { FormState } from "@/app/actions/types";

function CommandBox({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <code className="block overflow-x-auto rounded-md bg-zinc-950 px-3 py-2 text-xs text-zinc-300">{command}</code>
      <button
        type="button"
        className="self-start text-xs font-semibold text-sky-400 hover:text-sky-300"
        onClick={async () => {
          await navigator.clipboard.writeText(command);
          setCopied(true);
        }}
      >
        {copied ? "Copiado!" : "Copiar comando"}
      </button>
    </div>
  );
}

/**
 * PARTIDA LIBERADA (organizador). Uma ação só: carrega times e mapa no
 * MatchZy (sem reiniciar uma partida que já está lá), deixa no aquecimento
 * até todos darem .ready e leva todo mundo para a página da partida.
 */
export function ReleaseBox({ lobbyId }: { lobbyId: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<FormState, FormData>(releaseMatch, {});
  useEffect(() => {
    if (state.href) router.push(state.href);
  }, [state.href, router]);
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-emerald-700/60 bg-emerald-500/5 p-4">
      <div>
        <h2 className="section-title">Liberar a partida</h2>
        <p className="text-sm text-zinc-400">
          Carrega times e mapa no servidor e leva os 10 para a página da partida, onde cada um toca em{" "}
          <strong className="text-zinc-200">PARTIDA LIBERADA</strong> e o CS2 abre já conectando. O servidor fica no
          aquecimento, sem contagem, até todo mundo dar <code>.ready</code>.
        </p>
      </div>
      <form action={action} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="id" value={lobbyId} />
        <button
          disabled={pending || !!state.href}
          className="rounded-md bg-emerald-500 px-5 py-2.5 font-display text-lg font-bold tracking-wide text-zinc-950 uppercase hover:bg-emerald-400 disabled:opacity-50"
        >
          {pending ? "Liberando…" : state.href ? "Abrindo a partida…" : "Partida liberada"}
        </button>
        {state.error && <span role="alert" className="text-sm text-red-400">{state.error}</span>}
        {state.ok && <span className="text-sm text-emerald-400">{state.ok}</span>}
      </form>
      {state.command && <CommandBox command={state.command} />}
    </section>
  );
}

/**
 * Ferramenta do organizador na página da partida (o antigo "Só carregar"):
 * reenviar a partida ao servidor depois de reiniciá-lo. Recusa se a partida
 * já começou lá, e fica no audit_log.
 */
export function ServerTools({
  lobbyId,
  lastEvent,
  pendingCommand,
}: {
  lobbyId: string;
  lastEvent: string | null;
  /** O site ainda não conseguiu carregar a partida no servidor: comando para colar no console. */
  pendingCommand?: string | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(resendToServer, {});
  const command = state.command ?? pendingCommand ?? null;
  return (
    <details open={!!pendingCommand} className="rounded-xl border border-sky-800/70 bg-sky-500/5 p-4 text-sm">
      <summary className="cursor-pointer font-semibold text-sky-300">Ferramentas do organizador</summary>
      <div className="mt-3 flex flex-col gap-3">
        <p className="text-zinc-400">
          {lastEvent
            ? `Servidor conectado ao site: último aviso às ${lastEvent}.`
            : "O servidor ainda não mandou nenhum aviso de jogo."}{" "}
          Use <strong className="text-zinc-200">Reenviar ao servidor</strong> só se o servidor reiniciou ou não pegou a
          partida. Ele encerra o que estiver montado lá e carrega esta de novo.
        </p>
        <form action={action} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="id" value={lobbyId} />
          <button
            disabled={pending}
            className="rounded-md border border-sky-700 px-4 py-2 font-semibold text-sky-300 hover:bg-sky-500/10 disabled:opacity-50"
          >
            {pending ? "Enviando…" : "Reenviar ao servidor"}
          </button>
          {state.ok && <span className="text-emerald-400">{state.ok}</span>}
          {state.error && <span role="alert" className="text-red-400">{state.error}</span>}
        </form>
        {pendingCommand && !state.ok && (
          <p className="font-semibold text-amber-300">
            O site não conseguiu carregar a partida no servidor. Cole este comando no console do painel do servidor:
          </p>
        )}
        {command && <CommandBox command={command} />}
        <a href={`/lobbies/${lobbyId}?gerenciar=1`} className="self-start text-xs text-zinc-400 hover:text-amber-400">
          Abrir o lobby (placar à mão, abandono, cancelar) →
        </a>
      </div>
    </details>
  );
}
