"use client";

import { useActionState } from "react";
import { registerFalta } from "@/app/actions/discipline";
import type { FormState } from "@/app/actions/types";
import { Alert, Button } from "@/components/ui";
import { COMMITMENT } from "@/lib/commitment";

const input = "rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100";

export function FaltaForm({ players }: { players: { id: string; nickname: string }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(registerFalta, {});
  const f = state.fields ?? {};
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
          <select name="reason" className={input} defaultValue="no_show">
            <option value="no_show">Não apareceu (−{COMMITMENT.noShow})</option>
            <option value="abandon">Abandonou a partida (−{COMMITMENT.abandon})</option>
          </select>
          {f.reason && <span className="text-xs text-red-400">{f.reason}</span>}
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-zinc-300">Observação (opcional, o jogador vê)</span>
        <input name="note" maxLength={300} className={input} placeholder="Ex.: saiu no meio do 2º mapa" />
      </label>
      <Button disabled={pending} className="self-start">
        {pending ? "Registrando…" : "Registrar falta"}
      </Button>
    </form>
  );
}
