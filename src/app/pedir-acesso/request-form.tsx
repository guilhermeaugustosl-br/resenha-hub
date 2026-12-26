"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestAccess } from "@/app/actions/access-requests";
import type { FormState } from "@/app/actions/types";
import { LINK } from "@/components/data";
import { keepValues } from "@/components/keep-form";
import { SpamNote } from "@/components/spam-note";
import { Alert, Button, Field } from "@/components/ui";

export function RequestForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(requestAccess, {});
  const f = state.fields ?? {};
  if (state.ok)
    return (
      <div className="flex flex-col gap-3">
        <Alert kind="ok">{state.ok}</Alert>
        <SpamNote />
      </div>
    );
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-4">
      <p className="text-sm text-zinc-300">
        Um admin da Resenha olha cada pedido. Se aprovar, você recebe por e-mail o link para criar sua senha.
      </p>
      {state.error && <Alert kind="error">{state.error}</Alert>}
      <Field label="Nick" name="nickname" required maxLength={24} autoComplete="nickname" error={f.nickname} hint="O que a galera conhece. Dá para mudar depois." />
      <Field label="E-mail" name="email" type="email" required autoComplete="email" error={f.email} hint="O link chega aqui. Só os admins veem." />
      <SpamNote />
      <Field label="Recado" name="message" maxLength={200} error={f.message} hint="Opcional. Quem te chamou? Ajuda o admin a saber quem é você." />
      {/* Armadilha para robô: pessoas e leitores de tela não passam por aqui. */}
      <div aria-hidden className="hidden">
        <input name="site" tabIndex={-1} autoComplete="off" />
      </div>
      <p className="text-sm leading-relaxed text-zinc-300">
        Ao pedir, você concorda com a{" "}
        <Link href="/privacidade" target="_blank" className={LINK}>
          Política de privacidade
        </Link>
        . Menor de 18 anos? Seu responsável precisa saber e concordar.
      </p>
      <Button disabled={pending} aria-busy={pending || undefined} className="aria-busy:cursor-wait">
        {pending && <span aria-hidden className="spinner size-[0.9em]" />}
        {pending ? "Enviando…" : "Enviar pedido"}
      </Button>
    </form>
  );
}
