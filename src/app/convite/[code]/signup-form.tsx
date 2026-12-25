"use client";

import Link from "next/link";
import { useActionState } from "react";
import { redeemInvite } from "@/app/actions/auth";
import { keepValues } from "@/components/keep-form";
import type { FormState } from "@/app/actions/types";
import { LINK } from "@/components/data";
import { Alert, Button, Field } from "@/components/ui";

export function SignupForm({ code }: { code: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(redeemInvite.bind(null, code), {});
  const f = state.fields ?? {};
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-4">
      {state.error && <Alert kind="error">{state.error}</Alert>}
      <Field label="Nick" name="nickname" required maxLength={24} autoComplete="nickname" error={f.nickname} hint="Como você aparece nos lobbies e no ranking." />
      <Field label="E-mail" name="email" type="email" required autoComplete="email" error={f.email} hint="Ninguém da comunidade vê seu e-mail." />
      <Field label="Senha" name="password" type="password" required minLength={10} autoComplete="new-password" error={f.password} hint="Pelo menos 10 caracteres." />
      <Field label="Confirmar senha" name="confirm" type="password" required autoComplete="new-password" error={f.confirm} />
      <p className="text-sm leading-relaxed text-zinc-300">
        Ao criar a conta, você concorda com a{" "}
        <Link href="/privacidade" target="_blank" className={LINK}>
          Política de privacidade
        </Link>
        . Menor de 18 anos? Seu responsável precisa saber e concordar.
      </p>
      <Button disabled={pending}>{pending ? "Criando conta…" : "Criar conta"}</Button>
    </form>
  );
}
