"use client";

import { useActionState, useState } from "react";
import { createInvite } from "@/app/actions/invites";
import { roleLabel, type Role } from "@/lib/permissions";
import type { FormState } from "@/app/actions/types";
import { Alert, Button } from "@/components/ui";

/** Mensagem pronta para mandar no privado junto com o link. */
export function inviteMessage(link: string) {
  return (
    `Fala! Seu convite para o RESENHA HUB, o site dos mix da Resenha 🎯\n\n` +
    `${link}\n\n` +
    `O link é só seu e funciona uma vez. Crie a conta com e-mail e senha e cole seu SteamID64 no perfil ` +
    `(o site ensina onde achar). O site nunca pede login nem senha da Steam.`
  );
}

function CopyButton({ text, label = "Copiar" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
      }}
    >
      {done ? "Copiado" : label}
    </Button>
  );
}

function LinkRow({ link, n }: { link: string; n?: number }) {
  const [sent, setSent] = useState(false);
  return (
    <li className={`flex flex-wrap items-center gap-2 border-b border-zinc-800/70 pb-3 sm:border-0 sm:pb-0 ${sent ? "opacity-50" : ""}`}>
      {n !== undefined && <span className="text-xs text-zinc-500 tabular-nums sm:w-6 sm:text-right">{n}</span>}
      <input
        readOnly
        value={link}
        aria-label={n !== undefined ? `Link de convite ${n}` : "Link de convite"}
        className="min-w-0 basis-full rounded-md sm:basis-auto sm:flex-1 border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs"
      />
      <CopyButton text={inviteMessage(link)} label="Copiar mensagem" />
      <a
        href={`https://wa.me/?text=${encodeURIComponent(inviteMessage(link))}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => setSent(true)}
        className="flex min-h-10 items-center rounded-md border border-emerald-700/70 px-3 py-2 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/10"
      >
        WhatsApp
      </a>
    </li>
  );
}

export function InviteForm({ roles }: { roles: Role[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createInvite, {});
  const links = state.links ?? (state.link ? [state.link] : []);
  const select = "rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100";
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-zinc-300">Papel</span>
          <select name="role" defaultValue="member" className={select}>
            {roles.map((r) => (
              <option key={r} value={r}>
                {roleLabel[r]}
              </option>
            ))}
          </select>
          {state.fields?.role && <span className="text-xs text-red-400">{state.fields.role}</span>}
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-zinc-300">Vale por</span>
          <select name="days" defaultValue="7" className={select}>
            <option value="1">1 dia</option>
            <option value="7">7 dias</option>
            <option value="30">30 dias</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-zinc-300">Quantos links</span>
          <input
            name="count"
            type="number"
            min={1}
            max={60}
            defaultValue={1}
            inputMode="numeric"
            className={`${select} w-24`}
          />
        </label>
      </div>
      <Button disabled={pending} className="self-start">
        {pending ? "Gerando…" : "Gerar convites"}
      </Button>
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.fields?.count && <Alert kind="error">Escolha de 1 a 60 links.</Alert>}
      {links.length > 0 && (
        <div className="flex flex-col gap-3">
          <Alert kind="ok">{state.ok}</Alert>
          <ul className="flex flex-col gap-2">
            {links.map((l, i) => (
              <LinkRow key={l} link={l} n={links.length > 1 ? i + 1 : undefined} />
            ))}
          </ul>
          {links.length > 1 && (
            <div className="self-start">
              <CopyButton text={links.join("\n")} label="Copiar todos os links" />
            </div>
          )}
          <p className="text-xs text-zinc-500">
            Cada link funciona uma única vez: mande um para cada pessoa, no privado. O botão WhatsApp abre a conversa
            com a mensagem pronta para você escolher o contato. Eles não aparecem de novo depois que você sair desta
            tela.
          </p>
        </div>
      )}
    </form>
  );
}
