"use client";

import { useActionState } from "react";
import { saveCommunityLink } from "@/app/actions/community-links";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Field, Select } from "@/components/ui";
import { KINDS, SECTIONS, type CommunityLink } from "@/lib/community-links";

export function LinkForm({ link }: { link?: CommunityLink }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveCommunityLink, {});
  const f = state.fields ?? {};
  const key = link?.id ?? "novo";
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="ok">{state.ok}</Alert>}
      {link && <input type="hidden" name="id" value={link.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Bloco" id={`sec-${key}`} name="section" defaultValue={link?.section ?? "teamspeak"}>
          {SECTIONS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </Select>
        <Select label="Tipo" id={`kind-${key}`} name="kind" defaultValue={link?.kind ?? "copy"}>
          {KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </Select>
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
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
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
