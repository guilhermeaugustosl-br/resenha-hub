"use client";

import Link from "next/link";
import { useActionState } from "react";
import { updateProfile } from "@/app/actions/profile";
import type { FormState } from "@/app/actions/types";
import { LINK } from "@/components/data";
import { keepValues } from "@/components/keep-form";
import { Alert, Button, Field } from "@/components/ui";

export function ProfileForm({ nickname, steamId }: { nickname: string; steamId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateProfile, {});
  const f = state.fields ?? {};
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="ok">{state.ok}</Alert>}
      {/* `key`: depois de salvar, o campo mostra o valor já limpo que foi guardado. */}
      <Field key={`nick-${nickname}`} label="Nick" name="nickname" defaultValue={nickname} required maxLength={24} error={f.nickname} />
      <Field
        key={`steam-${steamId}`}
        label="SteamID64"
        // Alvo do tour (src/lib/tours.ts).
        id="f-steamId"
        name="steamId"
        defaultValue={steamId}
        error={f.steamId}
        hint={<>Necessário para entrar no servidor. 17 dígitos ou o link steamcommunity.com/profiles/…{" "}<Link href="/ajuda#steamid" className={LINK}>Onde acho?</Link> Também mostra seu level da Faceit e Premier no perfil. Nunca pedimos login da Steam.</>}
      />
      <Button disabled={pending}>{pending ? "Salvando…" : "Salvar"}</Button>
    </form>
  );
}
