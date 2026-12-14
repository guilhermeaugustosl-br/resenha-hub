"use client";

import { useActionState } from "react";
import { createLobby } from "@/app/actions/lobbies";
import { keepValues } from "@/components/keep-form";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Field } from "@/components/ui";

const select = "rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100";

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
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-zinc-300">Formato</span>
        <select name="format" defaultValue="bo1" className={select}>
          <option value="bo1">MD1 (melhor de 1)</option>
          <option value="bo3">MD3 (melhor de 3)</option>
        </select>
        {f.format && <span className="text-xs text-red-400">{f.format}</span>}
      </label>
      <Field label="Dia e hora (horário de Brasília)" name="scheduledAt" type="datetime-local" error={f.scheduledAt} defaultValue={scheduledAt} hint={scheduledAt ? "Horário da agenda: quem marcou recebe aviso para entrar." : "Opcional. Deixe vazio para um lobby 'agora'."} />
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-zinc-300">Servidor</span>
        <select name="serverId" defaultValue={servers[0]?.id ?? ""} className={select}>
          <option value="">Definir depois</option>
          {servers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {servers.length === 0 && <span className="text-xs text-zinc-500">Nenhum servidor cadastrado ainda (admin: menu Servidores).</span>}
      </label>
      <label className="flex items-center gap-2 text-sm text-zinc-300">
        <input type="checkbox" name="iPlay" defaultChecked className="size-4 accent-amber-500" />
        Eu vou jogar (já entro no lobby)
      </label>
      {f.iPlay && <span className="-mt-3 text-xs text-red-400">{f.iPlay}</span>}
      <label className="flex items-start gap-2 text-sm text-zinc-300">
        <input type="checkbox" name="practice" className="mt-0.5 size-4 accent-amber-500" />
        <span>
          Partida de treino
          <span className="block text-xs text-zinc-500">
            Mesmo fluxo (times, veto, servidor e placar), mas não mexe em rating, patente, ranking, temporada, conquistas
            nem punições.
          </span>
        </span>
      </label>
      <Button disabled={pending}>{pending ? "Criando…" : "Criar lobby"}</Button>
    </form>
  );
}
