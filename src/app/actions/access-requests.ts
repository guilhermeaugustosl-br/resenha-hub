"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getDb } from "@/db";
import {
  approveAccessRequestTx,
  invitedLogin,
  markEmailed,
  rejectAccessRequestTx,
  submitAccessRequest,
} from "@/lib/access-requests";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { clientIp } from "@/lib/login-limit";
import { recado, recadoErro } from "@/lib/recado";
import { siteOrigin } from "@/lib/site";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { accessRequestSchema, fieldErrors } from "@/lib/validation";
import type { FormState } from "./types";

const SENT =
  "Pedido enviado! Um admin vai olhar e, se aprovar, o link para criar sua senha chega no seu e-mail.";

/** Formulário público. A resposta é a mesma se o e-mail já tiver conta ou pedido. */
export async function requestAccess(_prev: FormState, form: FormData): Promise<FormState> {
  // Campo escondido que só robô preenche: finge que deu certo.
  if (String(form.get("site") ?? "") !== "") return { ok: SENT };
  const parsed = accessRequestSchema.safeParse({
    nickname: form.get("nickname") ?? "",
    email: form.get("email") ?? "",
    message: form.get("message") ?? "",
  });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const r = await submitAccessRequest(getDb() as AnyDb, parsed.data, clientIp(await headers()));
  if (r === "too_many")
    return { error: "Já saíram vários pedidos dessa internet hoje. Tente amanhã ou fale com um admin no grupo." };
  if (r === "queue_full")
    return { error: "Tem muitos pedidos na fila agora. Tente mais tarde ou fale com um admin no grupo." };
  revalidatePath("/admin/pedidos");
  return { ok: SENT };
}

const idOf = (form: FormData) => {
  const id = String(form.get("id") ?? "");
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
};

/**
 * Aprova e manda o link por e-mail. Se o e-mail não sair (sem SMTP, limite), a
 * aprovação vale do mesmo jeito e o admin recebe o link para mandar ele mesmo.
 */
export async function approveAccessRequest(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer("admin");
  const id = idOf(form);
  if (!id) return { error: "Pedido inválido." };
  const db = getDb() as AnyDb;
  const r = await approveAccessRequestTx(db, me.id, id);
  if (!r.ok) {
    revalidatePath("/admin/pedidos");
    return { error: r.error };
  }
  const link = `${await siteOrigin()}/convite/${r.code}`;
  const emailed = await emailInvite(db, r.email, link).catch((e) => {
    console.error("emailInvite", e);
    return false;
  });
  if (emailed) await markEmailed(db, id);
  revalidatePath("/admin/pedidos");
  revalidatePath("/admin/convites");
  return {
    ok: emailed
      ? `${r.nickname} aprovado. O link foi para ${r.email}. Avise para conferir a caixa de spam.`
      : `${r.nickname} aprovado, mas o e-mail não saiu. Mande o link você mesmo para ${r.email}.`,
    link,
    mailTo: r.email,
    emailed,
  };
}

/** Pede ao Supabase o e-mail "Invite user". O botão dele abre o nosso /convite/<código>. */
async function emailInvite(db: AnyDb, email: string, link: string): Promise<boolean> {
  const { admin } = createSupabaseAdminClient().auth;
  // Quem abriu um link anterior e não terminou já conta como confirmado, e aí o
  // Supabase recusa convidar de novo. A conta está vazia: recomeça.
  const old = await invitedLogin(db, email);
  if (old) await admin.deleteUser(old.id);
  const { error } = await admin.inviteUserByEmail(email, { redirectTo: link });
  if (error) console.error("inviteUserByEmail", error.status, error.code, error.message);
  return !error;
}

export async function rejectAccessRequest(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = idOf(form);
  if (!id) return;
  const nickname = await rejectAccessRequestTx(getDb() as AnyDb, me.id, id);
  if (nickname) await recado("Pedido recusado", { texto: `${nickname} não recebe aviso.`, tom: "neutro" });
  else await recadoErro("Outro admin já decidiu esse pedido.");
  revalidatePath("/admin/pedidos");
}
