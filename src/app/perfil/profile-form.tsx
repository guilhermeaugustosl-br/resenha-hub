"use client";

import Link from "next/link";
import { useActionState } from "react";
import { updateProfile } from "@/app/actions/profile";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Field } from "@/components/ui";

export function ProfileForm({
  nickname,
  steamId,
  gcId,
  gcLevel,
}: {
  nickname: string;
  steamId: string;
  gcId: string;
  gcLevel: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateProfile, {});
  const f = state.fields ?? {};
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="ok">{state.ok}</Alert>}
      <Field label="Nick" name="nickname" defaultValue={nickname} required maxLength={24} error={f.nickname} />
      <Field
        label="SteamID64"
        name="steamId"
        defaultValue={steamId}
        error={f.steamId}
        hint={<>Necessário para entrar no servidor. 17 dígitos ou o link steamcommunity.com/profiles/…{" "}<Link href="/ajuda#steamid" className="text-amber-400 underline">Onde acho?</Link> Também mostra seu level da Faceit e o Premier no perfil. Nunca pedimos login da Steam.</>}
      />
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <Field
          label="Perfil da Gamers Club"
          name="gcId"
          defaultValue={gcId}
          error={f.gcId}
          placeholder="gamersclub.com.br/player/…"
          hint="Opcional. A GC não tem API, então você mesmo informa."
        />
        <Field
          label="Level GC"
          name="gcLevel"
          type="number"
          min={1}
          max={21}
          defaultValue={gcLevel}
          error={f.gcLevel}
        />
      </div>
      <Button disabled={pending}>{pending ? "Salvando…" : "Salvar"}</Button>
    </form>
  );
}
