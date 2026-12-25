"use client";

import { useActionState } from "react";
import { createLobby } from "@/app/actions/lobbies";
import { keepValues } from "@/components/keep-form";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Check, Field, Select } from "@/components/ui";

export function LobbyForm({
  servers,
  scheduledAt,
}: {
  servers: { id: string; name: string }[];
  scheduledAt?: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(createLobby, {});
  const f = state.fields ?? {};
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      <Select label="Formato" name="format" defaultValue="bo1" error={f.format}>
        <option value="bo1">MD1 (melhor de 1)</option>
        <option value="bo3">MD3 (melhor de 3)</option>
      </Select>
      <Field label="Dia e hora (horário de Brasília)" name="scheduledAt" type="datetime-local" error={f.scheduledAt} defaultValue={scheduledAt} hint={scheduledAt ? "Horário da agenda: quem marcou recebe aviso para entrar." : "Opcional. Deixe vazio para um lobby 'agora'."} />
      <Select
        label="Servidor"
        name="serverId"
        defaultValue={servers[0]?.id ?? ""}
        hint={servers.length === 0 && "Nenhum servidor cadastrado ainda (admin: menu Servidores)."}
      >
        <option value="">Definir depois</option>
        {servers.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
      <Check name="iPlay" defaultChecked label="Eu vou jogar (já entro no lobby)" error={f.iPlay} />
      <Check
        name="practice"
        label="Partida de treino"
        hint="Mesmo fluxo (times, veto, servidor e placar), mas não mexe em RP, ranking, temporada, conquistas nem punições."
      />
      <Button disabled={pending}>{pending ? "Criando…" : "Criar lobby"}</Button>
    </form>
  );
}
