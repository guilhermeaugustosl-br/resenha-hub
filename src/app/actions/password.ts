"use server";

import { redirect } from "next/navigation";
import { siteOrigin } from "@/lib/site";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fieldErrors, forgotPasswordSchema, newPasswordSchema } from "@/lib/validation";
import { recado } from "@/lib/recado";
import type { FormState } from "./types";

const SENT =
  "Se esse e-mail tiver conta, chegou um link para criar uma senha nova. Confira também o spam. O link vale por 1 hora.";

/**
 * Manda o link de troca de senha. A resposta é sempre a mesma, exista a conta
 * ou não, para não revelar quem tem cadastro. O próprio Supabase limita
 * quantos e-mails saem por hora.
 */
export async function requestPasswordReset(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const redirectTo = `${await siteOrigin()}/auth/confirm?next=/redefinir-senha`;
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo });
  if (error) {
    if (error.status === 429)
      return { error: "Muitos pedidos agora. Espere alguns minutos e tente de novo." };
    console.error("requestPasswordReset", error.message);
  }
  return { ok: SENT };
}

/** Grava a senha nova de quem abriu o link do e-mail (já com sessão). */
export async function updatePassword(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user)
    return { error: "O link venceu ou já foi usado. Peça um novo em “Esqueci minha senha”." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (/same|different/i.test(error.message))
      return { fields: { password: "Use uma senha diferente da anterior." } };
    if (/weak|password/i.test(error.message))
      return { fields: { password: "Senha fraca demais. Tente outra." } };
    console.error("updatePassword", error.message);
    return { error: "Não foi possível trocar a senha agora. Tente de novo." };
  }
  // Quem estiver logado com a senha antiga em outro aparelho sai.
  const { error: outErr } = await supabase.auth.signOut({ scope: "others" });
  if (outErr) console.error("updatePassword signOut", outErr.message);
  await recado("Senha trocada");
  redirect("/");
}
