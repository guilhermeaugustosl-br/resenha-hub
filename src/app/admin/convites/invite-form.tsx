"use client";

import { useActionState, useState } from "react";
import { createInvite } from "@/app/actions/invites";
import type { FormState } from "@/app/actions/types";
import { Alert, Button } from "@/components/ui";

export function InviteForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createInvite, {});
  const [copied, setCopied] = useState(false);
  const select = "rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100";
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-zinc-300">Papel</span>
          <select name="role" defaultValue="member" className={select}>
            <option value="member">Jogador</option>
            <option value="organizer">Organizador</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-zinc-300">Vale por</span>
          <select name="days" defaultValue="7" className={select}>
            <option value="1">1 dia</option>
            <option value="7">7 dias</option>
            <option value="30">30 dias</option>
          </select>
        </label>
      </div>
      <Button disabled={pending} className="self-start">
        {pending ? "Gerando…" : "Gerar link de convite"}
      </Button>
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.link && (
        <div className="flex flex-col gap-2">
          <Alert kind="ok">{state.ok}</Alert>
          <div className="flex gap-2">
            <input readOnly value={state.link} className="flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs" />
            <Button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(state.link!);
                setCopied(true);
              }}
            >
              {copied ? "Copiado" : "Copiar"}
            </Button>
          </div>
          <p className="text-xs text-zinc-500">Mande no privado do WhatsApp. O link funciona uma única vez.</p>
        </div>
      )}
    </form>
  );
}
