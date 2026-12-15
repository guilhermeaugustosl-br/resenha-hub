"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { deletePlayer, setPlayerRole, updatePlayer } from "@/app/actions/admin";
import type { FormState } from "@/app/actions/types";
import { Alert, Button, Field } from "@/components/ui";
import { keepValues } from "@/components/keep-form";
import { SubmitButton } from "@/components/submit-button";
import { roleLabel, type Role } from "@/lib/permissions";

const iconBtn =
  "flex size-9 items-center justify-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-30";

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/** Engrenagem (editar) e X (excluir) de cada linha da lista de usuários. */
export function UserRowActions({
  id,
  nickname,
  canManage,
}: {
  id: string;
  nickname: string;
  canManage: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [state, action] = useActionState<FormState, FormData>(deletePlayer, {});
  if (confirming && !state.ok) {
    return (
      <form action={action} className="flex flex-col items-start gap-1">
        <input type="hidden" name="playerId" value={id} />
        <span className="text-xs text-zinc-300">Excluir {nickname}?</span>
        <span className="flex gap-1">
          <SubmitButton
            pending="..."
            className="rounded border border-red-700 px-2 py-1 text-xs font-semibold text-red-300 hover:bg-red-500/10"
          >
            Excluir
          </SubmitButton>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="rounded px-2 py-1 text-xs text-zinc-400 hover:text-white"
          >
            Cancelar
          </button>
        </span>
        {state.error && <span className="max-w-48 text-xs text-red-400">{state.error}</span>}
      </form>
    );
  }
  return (
    <span className="flex items-center gap-1.5">
      {canManage ? (
        <Link
          href={`/admin/usuarios/${id}`}
          aria-label={`Editar ${nickname}`}
          title="Editar"
          className={`${iconBtn} border-sky-700/70 text-sky-300 hover:bg-sky-500/15`}
        >
          <GearIcon />
        </Link>
      ) : (
        <span aria-hidden title="Sem permissão" className={`${iconBtn} border-zinc-800 text-zinc-700`}>
          <GearIcon />
        </span>
      )}
      <button
        type="button"
        disabled={!canManage}
        onClick={() => setConfirming(true)}
        aria-label={`Excluir ${nickname}`}
        title={canManage ? "Excluir" : "Sem permissão"}
        className={`${iconBtn} border-red-800/70 text-red-300 hover:bg-red-500/15`}
      >
        <XIcon />
      </button>
    </span>
  );
}

export function EditDataForm({
  id,
  nickname,
  steamId64,
}: {
  id: string;
  nickname: string;
  steamId64: string | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(updatePlayer, {});
  const f = state.fields ?? {};
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-3">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="ok">{state.ok}</Alert>}
      <input type="hidden" name="playerId" value={id} />
      <Field label="Apelido" name="nickname" defaultValue={nickname} required error={f.nickname} />
      <Field
        label="SteamID64"
        name="steamId"
        defaultValue={steamId64 ?? ""}
        placeholder="7656119..."
        hint="Pode colar o link do perfil da Steam. Deixe vazio para tirar."
        error={f.steamId}
      />
      <Button disabled={pending} className="self-start">
        {pending ? "Salvando..." : "Salvar dados"}
      </Button>
    </form>
  );
}

export function RoleForm({ id, role, roles }: { id: string; role: Role; roles: Role[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(setPlayerRole, {});
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-3">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="ok">{state.ok}</Alert>}
      <input type="hidden" name="playerId" value={id} />
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-zinc-300">Papel</span>
        <select
          name="role"
          defaultValue={role}
          className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 sm:w-64"
        >
          {roles.map((r) => (
            <option key={r} value={r}>
              {roleLabel[r]}
            </option>
          ))}
        </select>
      </label>
      <Button disabled={pending} className="self-start">
        {pending ? "Salvando..." : "Salvar papel"}
      </Button>
    </form>
  );
}

export function DeleteForm({ id, nickname }: { id: string; nickname: string }) {
  const [state, action] = useActionState<FormState, FormData>(deletePlayer, {});
  const [sure, setSure] = useState(false);
  if (state.ok)
    return (
      <Alert kind="ok">
        {nickname} foi excluído. <Link href="/admin/usuarios" className="underline">Voltar para Usuários</Link>
      </Alert>
    );
  return (
    <form action={action} className="flex flex-col gap-3">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      <input type="hidden" name="playerId" value={id} />
      <label className="flex items-center gap-2 text-sm text-zinc-300">
        <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
        Entendi: {nickname} não entra mais no site e o e-mail fica livre.
      </label>
      <SubmitButton
        disabled={!sure}
        pending="Excluindo..."
        className="self-start rounded-md border border-red-800 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/10 disabled:opacity-40"
      >
        Excluir jogador
      </SubmitButton>
    </form>
  );
}
