"use client";

import { useActionState } from "react";
import { registerFalta } from "@/app/actions/discipline";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Field, Select } from "@/components/ui";
import { COMMITMENT } from "@/lib/commitment";

export function FaltaForm({ players }: { players: { id: string; nickname: string }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(registerFalta, {});
  const f = state.fields ?? {};
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="ok">{state.ok}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Jogador" name="playerId" required defaultValue="" error={f.playerId}>
          <option value="" disabled>
            Escolha…
          </option>
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nickname}
            </option>
          ))}
        </Select>
        <Select label="Motivo" name="reason" defaultValue="no_show" error={f.reason}>
          <option value="no_show">Não apareceu (−{COMMITMENT.noShow})</option>
          <option value="abandon">Abandonou a partida (−{COMMITMENT.abandon})</option>
        </Select>
      </div>
      <Field
        label="Observação"
        name="note"
        maxLength={300}
        placeholder="Ex.: saiu no meio do 2º mapa"
        hint="Opcional. O jogador vê."
      />
      <Button disabled={pending} className="self-start">
        {pending ? "Registrando…" : "Registrar falta"}
      </Button>
    </form>
  );
}
