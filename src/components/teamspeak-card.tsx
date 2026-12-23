"use client";

import Link from "next/link";
import { useActionState } from "react";
import { moveOnTeamspeak } from "@/app/actions/teamspeak";
import type { FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/submit-button";
import type { TsState } from "@/lib/teamspeak-db";

/**
 * TeamSpeak na partida: quem já está no canal do time, quem falta e o botão
 * para levar de novo. Os dados são da última conferência (não consulta o TS).
 */
export function TeamspeakCard({
  lobbyId,
  state,
  players,
  meId,
  canManage,
  joinUrl,
}: {
  lobbyId: string;
  state: TsState | null;
  /** Jogadores de verdade da partida (sem os de teste). */
  players: { playerId: string; nickname: string }[];
  meId: string;
  canManage: boolean;
  joinUrl: string;
}) {
  const [result, action] = useActionState<FormState, FormData>(moveOnTeamspeak, {});
  const playing = players.some((p) => p.playerId === meId);
  if (!playing && !canManage) return null;
  const names = (ids: string[] | undefined) =>
    players.filter((p) => ids?.includes(p.playerId)).map((p) => p.nickname).join(", ");
  const has = (ids: string[] | undefined) => !!ids?.includes(meId);
  const offline = names(state?.offline);
  const unlinked = names(state?.unlinked);
  const placed = players.filter((p) => state?.placed.includes(p.playerId)).length;

  return (
    <section aria-label="TeamSpeak" className="surface flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title text-lg">TeamSpeak</h2>
        {state && (
          <span className="text-sm text-zinc-400">
            {placed} de {players.length} no canal do time
          </span>
        )}
      </div>

      {playing && has(state?.unlinked) && (
        <p className="text-sm text-zinc-300">
          Seu TS ainda não está ligado ao site.{" "}
          <Link href="/perfil#teamspeak" className="font-semibold text-amber-400 underline">
            Ligar meu TS
          </Link>
        </p>
      )}
      {playing && has(state?.offline) && (
        <p className="text-sm text-zinc-300">
          Você não estava no TeamSpeak na hora de separar os times.{" "}
          <a href={joinUrl} className="font-semibold text-amber-400 underline">
            Abrir o TeamSpeak
          </a>
        </p>
      )}
      {canManage && (offline || unlinked) && (
        <dl className="flex flex-col gap-1 text-sm text-zinc-400">
          {offline && (
            <div>
              <dt className="inline font-semibold text-zinc-300">Fora do TS: </dt>
              <dd className="inline">{offline}</dd>
            </div>
          )}
          {unlinked && (
            <div>
              <dt className="inline font-semibold text-zinc-300">Sem TS ligado: </dt>
              <dd className="inline">{unlinked}</dd>
            </div>
          )}
        </dl>
      )}
      {canManage && state?.error && !result.ok && (
        <p role="alert" className="text-sm text-red-300">
          Na última tentativa: {state.error}.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {playing && !has(state?.unlinked) && (
          <form action={action}>
            <input type="hidden" name="id" value={lobbyId} />
            <SubmitButton
              pending="Movendo…"
              className="min-h-10 rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-200 hover:border-amber-500"
            >
              Ir para o canal do meu time
            </SubmitButton>
          </form>
        )}
        {canManage && (
          <form action={action}>
            <input type="hidden" name="id" value={lobbyId} />
            <input type="hidden" name="who" value="all" />
            <SubmitButton
              pending="Movendo…"
              className="min-h-10 rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-200 hover:border-amber-500"
            >
              Separar os times de novo
            </SubmitButton>
          </form>
        )}
      </div>
      {result.error && (
        <p role="alert" className="text-sm text-red-300">
          {result.error}
        </p>
      )}
      {result.ok && (
        <p role="status" className="text-sm text-emerald-300">
          {result.ok}
        </p>
      )}
    </section>
  );
}
