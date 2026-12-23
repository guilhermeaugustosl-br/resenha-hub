"use client";

import { useActionState } from "react";
import {
  connectTeamspeakServer,
  disconnectTeamspeakServer,
  type TsServerFormState,
} from "@/app/actions/teamspeak-server";
import { Alert, Button, Field } from "@/components/ui";

export function TeamspeakServerForm({ address }: { address: string | null }) {
  const [state, action, pending] = useActionState<TsServerFormState, FormData>(connectTeamspeakServer, {});
  const f = state.fields ?? {};
  const v = state.values;
  const form = (
    // O React limpa o formulário depois de cada envio; a chave devolve o que foi digitado.
    <form key={JSON.stringify(v)} action={action} className="flex flex-col gap-4">
      <p className="text-sm text-zinc-400">
        Os dados estão no painel da hospedagem, na aba Inicialização. O site cria os canais Time A e Time B e um
        usuário só dele, que apenas vê quem está online, manda mensagem, move e muda o nome dos canais.
      </p>
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <Field
          label="Endereço do TeamSpeak"
          id="ts-address"
          name="address"
          placeholder="123.45.67.89:9987"
          defaultValue={v?.address}
          required
          error={f.address}
        />
        <Field
          label="Porta de query"
          id="ts-queryPort"
          name="queryPort"
          type="number"
          defaultValue={v?.queryPort ?? 10011}
          required
          error={f.queryPort}
        />
      </div>
      <Field
        label="Usuário de query"
        id="ts-login"
        name="login"
        defaultValue={v?.login ?? "serveradmin"}
        autoComplete="off"
        required
        error={f.login}
      />
      <Field
        label="Senha de query"
        id="ts-password"
        name="password"
        type="password"
        autoComplete="off"
        required
        error={f.password}
        hint="Usada só agora para configurar. O site não guarda esta senha."
      />
      <Button disabled={pending} className="self-start">
        {pending ? "Ligando, leva alguns segundos…" : "Ligar ao site"}
      </Button>
    </form>
  );

  return (
    <div className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && address && <Alert kind="ok">{state.ok}</Alert>}
      {address ? (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-mono text-zinc-300">{address}</span>
            <span className="text-emerald-400">Ligado ao site</span>
            <form action={disconnectTeamspeakServer} className="ml-auto">
              <button className="text-zinc-400 hover:text-white">Desligar do site</button>
            </form>
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer text-zinc-400 hover:text-white">Trocar de servidor ou ligar de novo</summary>
            <div className="mt-3">{form}</div>
          </details>
        </>
      ) : (
        form
      )}
    </div>
  );
}
