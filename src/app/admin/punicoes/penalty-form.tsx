"use client";

import { useActionState, useState } from "react";
import { applyPenalty } from "@/app/actions/discipline";
import type { FormState } from "@/app/actions/types";
import { Alert, Button } from "@/components/ui";

const input = "rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100";

export function PenaltyForm({ players, ladderText }: { players: { id: string; nickname: string }[]; ladderText: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(applyPenalty, {});
  const [mode, setMode] = useState("ladder");
  const [reason, setReason] = useState("no_show");
  const f = state.fields ?? {};
  const isStrike = reason === "no_show" || reason === "abandon";
  const effectiveMode = !isStrike && mode === "ladder" ? "warning" : mode;
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="ok">{state.ok}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-zinc-300">Jogador</span>
          <select name="playerId" required className={input} defaultValue="">
            <option value="" disabled>
              Escolha…
            </option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nickname}
              </option>
            ))}
          </select>
          {f.playerId && <span className="text-xs text-red-400">{f.playerId}</span>}
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-zinc-300">Motivo</span>
          <select name="reason" className={input} value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="no_show">Não apareceu / não confirmou (no-show)</option>
            <option value="abandon">Abandonou a partida</option>
            <option value="behavior">Comportamento</option>
            <option value="other">Outro</option>
          </select>
        </label>
      </div>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium text-zinc-300">Punição</legend>
        {isStrike && (
          <label className="flex items-center gap-2">
            <input type="radio" name="mode" value="ladder" checked={effectiveMode === "ladder"} onChange={() => setMode("ladder")} />
            Seguir a escada (recomendado): {ladderText}
          </label>
        )}
        <label className="flex items-center gap-2">
          <input type="radio" name="mode" value="warning" checked={effectiveMode === "warning"} onChange={() => setMode("warning")} />
          Só advertência
        </label>
        <label className="flex flex-wrap items-center gap-2">
          <input
            type="radio"
            name="mode"
            value="suspension"
            checked={effectiveMode === "suspension"}
            onChange={() => setMode("suspension")}
          />
          Suspensão de
          <input
            name="hours"
            type="number"
            min={1}
            max={8760}
            defaultValue={24}
            className={`${input} w-24 py-1`}
            aria-label="Horas de suspensão"
            onFocus={() => setMode("suspension")}
          />
          horas
        </label>
        {f.hours && <span className="text-xs text-red-400">{f.hours}</span>}
      </fieldset>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-zinc-300">Observação (opcional, o jogador vê)</span>
        <input name="note" maxLength={300} className={input} placeholder="Ex.: saiu no meio do 2º mapa" />
      </label>
      <Button disabled={pending} className="self-start">
        {pending ? "Registrando…" : "Registrar"}
      </Button>
    </form>
  );
}
