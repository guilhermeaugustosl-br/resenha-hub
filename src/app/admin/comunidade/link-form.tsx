"use client";

import { useActionState } from "react";
import { saveCommunityLink } from "@/app/actions/community-links";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Field } from "@/components/ui";
import { KINDS, SECTIONS, type CommunityLink } from "@/lib/community-links";

const selectCls =
  "rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 outline-none focus:border-amber-500";

export function LinkForm({ link }: { link?: CommunityLink }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveCommunityLink, {});
  const f = state.fields ?? {};
  const key = link?.id ?? "novo";
  return (
    <form action={action} className="flex flex-col gap-3">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="ok">{state.ok}</Alert>}
      {link && <input type="hidden" name="id" value={link.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={`sec-${key}`} className="text-sm font-medium text-zinc-300">
            Bloco
          </label>
          <select id={`sec-${key}`} name="section" defaultValue={link?.section ?? "teamspeak"} className={selectCls}>
            {SECTIONS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`kind-${key}`} className="text-sm font-medium text-zinc-300">
            Tipo
          </label>
          <select id={`kind-${key}`} name="kind" defaultValue={link?.kind ?? "copy"} className={selectCls}>
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <Field label="Nome" name="label" id={`label-${key}`} defaultValue={link?.label} placeholder="Sala RESENHA CS2" required error={f.label} />
      <Field
        label="Texto"
        name="value"
        id={`value-${key}`}
        defaultValue={link?.value ?? ""}
        placeholder="connect 1.2.3.4:27015"
        autoComplete="off"
        error={f.value}
        hint="O que aparece com o botão Copiar (endereço, comando ou senha)."
      />
      <Field
        label="Link"
        name="url"
        id={`url-${key}`}
        defaultValue={link?.url ?? ""}
        placeholder="https://… , steam://connect/… ou ts3server://…"
        error={f.url}
        hint="Obrigatório para Link e Vídeo. Opcional no texto para copiar (vira o botão Abrir)."
      />
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <Field label="Observação" name="note" id={`note-${key}`} defaultValue={link?.note ?? ""} error={f.note} />
        <Field
          label="Ordem"
          name="position"
          id={`pos-${key}`}
          type="number"
          min={0}
          max={999}
          defaultValue={link?.position ?? 10}
          error={f.position}
        />
      </div>
      <Button disabled={pending} className="self-start">
        {pending ? "Salvando…" : link ? "Salvar" : "Adicionar"}
      </Button>
    </form>
  );
}
