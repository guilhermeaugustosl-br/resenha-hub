"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { deletePlayer, setPlayerRole, updatePlayer } from "@/app/actions/admin";
import type { FormState } from "@/app/actions/types";
import { Icon } from "@/components/icons";
import { Alert, Button, buttonClass, Check, Field, Select } from "@/components/ui";
import { keepValues } from "@/components/keep-form";
import { SubmitButton } from "@/components/submit-button";
import { roleLabel, type Role } from "@/lib/permissions";

const iconBtn = "flex size-11 items-center justify-center rounded-controle border border-transparent text-zinc-300";
const noAccess = "disabled:cursor-not-allowed disabled:opacity-30";

/** Ajustes (editar) e X (excluir) de cada linha da lista de usuários. */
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
      <form action={action} className="flex flex-col items-start gap-2 py-2">
        <input type="hidden" name="playerId" value={id} />
        <span className="text-sm text-zinc-100">Excluir {nickname}?</span>
        <span className="flex gap-2 max-sm:flex-col">
          <SubmitButton pending="..." className={buttonClass("perigo")}>
            Excluir
          </SubmitButton>
          <Button type="button" variant="leve" onClick={() => setConfirming(false)}>
            Cancelar
          </Button>
        </span>
        {state.error && <span className="max-w-48 text-sm whitespace-normal text-ruim">{state.error}</span>}
      </form>
    );
  }
  return (
    <span className="flex items-center gap-1">
      {canManage ? (
        <Link
          href={`/admin/usuarios/${id}`}
          aria-label={`Editar ${nickname}`}
          title="Editar"
          className={`${iconBtn} hover:border-linha-campo hover:text-amber-300`}
        >
          <Icon name="ajusta" />
        </Link>
      ) : (
        <span aria-hidden title="Sem permissão" className={`${iconBtn} opacity-30`}>
          <Icon name="ajusta" />
        </span>
      )}
      <button
        type="button"
        disabled={!canManage}
        onClick={() => setConfirming(true)}
        aria-label={`Excluir ${nickname}`}
        title={canManage ? "Excluir" : "Sem permissão"}
        className={`${iconBtn} ${noAccess} not-disabled:hover:border-ruim not-disabled:hover:text-ruim`}
      >
        <Icon name="x" />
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
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-4">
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
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="ok">{state.ok}</Alert>}
      <input type="hidden" name="playerId" value={id} />
      <div className="max-w-64">
        <Select label="Papel" name="role" defaultValue={role}>
          {roles.map((r) => (
            <option key={r} value={r}>
              {roleLabel[r]}
            </option>
          ))}
        </Select>
      </div>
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
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      <input type="hidden" name="playerId" value={id} />
      <Check
        checked={sure}
        onChange={(e) => setSure(e.target.checked)}
        label={<>Entendi: {nickname} não entra mais no site e o e-mail fica livre.</>}
      />
      <SubmitButton disabled={!sure} pending="Excluindo..." className={`self-start ${buttonClass("perigo")}`}>
        Excluir jogador
      </SubmitButton>
    </form>
  );
}
