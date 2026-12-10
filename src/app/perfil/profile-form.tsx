"use client";

import { useActionState } from "react";
import { updateProfile } from "@/app/actions/profile";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Field } from "@/components/ui";

export function ProfileForm({ nickname, steamId }: { nickname: string; steamId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateProfile, {});
  const f = state.fields ?? {};
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="ok">{state.ok}</Alert>}
      <Field label="Nick" name="nickname" defaultValue={nickname} required maxLength={24} error={f.nickname} />
      <Field
        label="Steam (opcional)"
        name="steamId"
        defaultValue={steamId}
        error={f.steamId}
        hint="SteamID64 ou link steamcommunity.com/profiles/… Só para facilitar convites no jogo. Nunca pedimos login da Steam."
      />
      <Button disabled={pending}>{pending ? "Salvando…" : "Salvar"}</Button>
    </form>
  );
}
