"use client";

import { useActionState } from "react";
import { saveDisciplineSettings } from "@/app/actions/discipline";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Field } from "@/components/ui";
import type { DisciplineSettings } from "@/lib/discipline";

export function SettingsForm({ settings }: { settings: DisciplineSettings }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveDisciplineSettings, {});
  const f = state.fields ?? {};
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="ok">{state.ok}</Alert>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          label="Prazo do check-in (min)"
          name="checkinWindowMinutes"
          type="number"
          min={1}
          max={60}
          defaultValue={settings.checkinWindowMinutes}
          error={f.checkinWindowMinutes}
        />
        <Field
          label="Abre antes do horário (min)"
          name="checkinLeadMinutes"
          type="number"
          min={0}
          max={240}
          defaultValue={settings.checkinLeadMinutes}
          error={f.checkinLeadMinutes}
          hint="Só em lobby com horário marcado."
        />
        <Field
          label="Falta vale por (dias)"
          name="strikeWindowDays"
          type="number"
          min={1}
          max={365}
          defaultValue={settings.strikeWindowDays}
          error={f.strikeWindowDays}
        />
      </div>
      <Field
        label="Escada de punições (horas, por falta)"
        name="ladderHours"
        defaultValue={settings.ladderHours.join(", ")}
        error={f.ladderHours}
        hint="1ª falta, 2ª, 3ª… 0 = só advertência. Depois do último degrau, repete o último."
      />
      <Button disabled={pending} className="self-start">
        {pending ? "Salvando…" : "Salvar regras"}
      </Button>
    </form>
  );
}
