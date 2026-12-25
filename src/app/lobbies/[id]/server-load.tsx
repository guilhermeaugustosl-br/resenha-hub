"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { releaseMatch, resendToServer } from "@/app/actions/matchzy";
import type { FormState } from "@/app/actions/types";
import { Disclosure, MoreLink } from "@/components/data";
import { Button } from "@/components/ui";

function CommandBox({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <code className="block rounded-controle border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm wrap-anywhere text-zinc-100">{command}</code>
      <Button
        variant="secundario"
        type="button"
        className="self-start"
        onClick={async () => {
          await navigator.clipboard.writeText(command);
          setCopied(true);
        }}
      >
        {copied ? "Copiado!" : "Copiar comando"}
      </Button>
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
    <section className="painel flex flex-col gap-4 border-amber-700 p-4 sm:p-6">
      <div>
        <h2 className="section-title text-xl">Liberar a partida</h2>
        <p className="mt-2 text-sm leading-relaxed text-zinc-300">
          Carrega times e mapa no servidor e leva os 10 para a página da partida, onde cada um toca em{" "}
          <strong className="font-semibold text-zinc-100">PARTIDA LIBERADA</strong> e o CS2 abre já conectando. O servidor fica no
          aquecimento, sem contagem, até todo mundo dar <code>.ready</code>.
        </p>
      </div>
      <form action={action} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="id" value={lobbyId} />
        <Button size="lg" disabled={pending || !!state.href}>
          {pending ? "Liberando…" : state.href ? "Abrindo a partida…" : "Partida liberada"}
        </Button>
        {state.error && <span role="alert" className="text-sm text-ruim">{state.error}</span>}
        {state.ok && <span className="text-sm text-ok">{state.ok}</span>}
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
    <Disclosure open={!!pendingCommand} title="Ferramentas do organizador">
      <div className="flex flex-col gap-4">
        <p>
          {lastEvent
            ? `Servidor conectado ao site: último aviso às ${lastEvent}.`
            : "O servidor ainda não mandou nenhum aviso de jogo."}{" "}
          Use <strong className="font-semibold text-zinc-100">Reenviar ao servidor</strong> só se o servidor reiniciou ou não pegou a
          partida. Ele encerra o que estiver montado lá e carrega esta de novo.
        </p>
        <form action={action} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="id" value={lobbyId} />
          <Button variant="secundario" disabled={pending}>
            {pending ? "Enviando…" : "Reenviar ao servidor"}
          </Button>
          {state.ok && <span className="text-ok">{state.ok}</span>}
          {state.error && <span role="alert" className="text-ruim">{state.error}</span>}
        </form>
        {pendingCommand && !state.ok && (
          <p className="font-medium text-ruim">
            O site não conseguiu carregar a partida no servidor. Cole este comando no console do painel do servidor:
          </p>
        )}
        {command && <CommandBox command={command} />}
        <MoreLink href={`/lobbies/${lobbyId}?gerenciar=1`} className="self-start">
          Abrir o lobby (placar à mão, abandono, cancelar)
        </MoreLink>
      </div>
    </Disclosure>
  );
}
