"use server";

import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, schema } from "@/db";
import { invitedLogin, requestForInvite } from "@/lib/access-requests";
import { hashInviteCode } from "@/lib/crypto";
import { isUniqueViolation } from "@/lib/db-errors";
import {
  CONFIRM_NEXT,
  emailConfirmationRequired,
  PENDING_EMAIL_COOKIE,
  pendingAccountForInvite,
  RESEND_WINDOW_MIN,
  takeResendSlot,
} from "@/lib/email-confirmation";
import type { AnyDb } from "@/lib/lobby-db";
import { DEFAULT_RATING } from "@/lib/levels";
import {
  clearLoginFailures,
  clientIp,
  LOGIN_WINDOW_MIN,
  loginAllowed,
  recordLoginFailure,
} from "@/lib/login-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { siteOrigin } from "@/lib/site";
import { recado } from "@/lib/recado";
import {
  fieldErrors,
  forgotPasswordSchema,
  loginSchema,
  signupSchema,
} from "@/lib/validation";
import type { FormState } from "./types";

export async function login(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const db = getDb() as AnyDb;
  const who = { email: parsed.data.email, ip: clientIp(await headers()) };
  // Se a checagem falhar (ex.: banco fora), não trancamos todo mundo fora.
  const allowed = await loginAllowed(db, who).catch((e) => {
    console.error("loginAllowed", e);
    return true;
  });
  if (!allowed)
    return {
      error: `Muitas tentativas erradas. Espere ${LOGIN_WINDOW_MIN} minutos e tente de novo.`,
    };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  // Senha certa, mas o e-mail ainda não foi confirmado: aí pode dizer.
  if (error?.code === "email_not_confirmed") {
    return {
      error:
        "Falta confirmar seu e-mail. Abra o link que mandamos na hora do cadastro (confira o spam) ou peça outro abaixo.",
      pendingEmail: parsed.data.email,
    };
  }
  // Mensagem genérica: não revelamos se o e-mail existe.
  if (error) {
    await recordLoginFailure(db, who).catch((e) =>
      console.error("recordLoginFailure", e),
    );
    return { error: "E-mail ou senha incorretos." };
  }
  await clearLoginFailures(db, parsed.data.email).catch((e) =>
    console.error("clearLoginFailures", e),
  );
  redirect("/");
}

export async function logout(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  await recado("Você saiu da conta", { tom: "neutro" });
  redirect("/login");
}

/** Convite ainda utilizável? (não usado, não revogado, não vencido) */
function validInvite(codeHash: string) {
  const i = schema.invites;
  return and(
    eq(i.codeHash, codeHash),
    isNull(i.usedAt),
    isNull(i.revokedAt),
    gt(i.expiresAt, sql`now()`),
  );
}

export async function redeemInvite(
  code: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const { nickname, email, password } = parsed.data;
  const codeHash = hashInviteCode(code);
  const db = getDb();

  const [invite] = await db
    .select()
    .from(schema.invites)
    .where(validInvite(codeHash))
    .limit(1);
  const confirm = emailConfirmationRequired();
  if (!invite) {
    // Convite já usado por uma conta que não confirmou o e-mail: refaz o cadastro.
    const pending = confirm ? await pendingAccountForInvite(db as AnyDb, codeHash) : null;
    if (pending) return redoPendingSignup(pending, parsed.data);
    return { error: "Este convite não vale mais. Peça um novo a um admin." };
  }

  // Convite de um pedido aprovado só serve para o e-mail que o admin aprovou.
  const request = await requestForInvite(db as AnyDb, invite.id);
  if (request && request.email !== email)
    return { fields: { email: "Este convite é do e-mail que você usou no pedido de acesso." } };

  const taken = await db
    .select({ id: schema.players.id })
    .from(schema.players)
    .where(sql`lower(${schema.players.nickname}) = lower(${nickname})`)
    .limit(1);
  if (taken.length)
    return { fields: { nickname: "Esse nick já está em uso." } };

  // 1) Conta de login. O cadastro público está desligado; só o servidor cria contas.
  const admin = createSupabaseAdminClient();
  // O convite por e-mail já deixou uma conta sem senha no Supabase: dá lugar à de
  // verdade. Se a pessoa abriu aquele e-mail, ele já está confirmado.
  const invited = await invitedLogin(db as AnyDb, email);
  if (invited) await admin.auth.admin.deleteUser(invited.id);
  const needsConfirm = confirm && !(request && invited?.confirmed);
  const created = await admin.auth.admin.createUser({
    email,
    password,
    // Com a confirmação ligada, a conta nasce sem e-mail confirmado e só
    // entra depois de abrir o link.
    email_confirm: !needsConfirm,
  });
  if (created.error || !created.data.user) {
    const msg = created.error?.message ?? "";
    if (/already|registered|exists/i.test(msg))
      return { fields: { email: "Já existe uma conta com esse e-mail." } };
    if (/password/i.test(msg))
      return { fields: { password: "Senha fraca demais. Tente outra." } };
    return { error: "Não foi possível criar a conta agora. Tente de novo." };
  }
  const userId = created.data.user.id;

  // 2) Perfil + consumo do convite, numa transação com o convite travado.
  try {
    await db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(schema.invites)
        .where(validInvite(codeHash))
        .for("update")
        .limit(1);
      if (!locked) throw new Error("INVITE_GONE");
      const [player] = await tx
        .insert(schema.players)
        .values({
          userId,
          nickname,
          role: locked.role,
          ratingMu: DEFAULT_RATING.mu,
          ratingSigma: DEFAULT_RATING.sigma,
        })
        .returning({ id: schema.players.id });
      await tx
        .update(schema.invites)
        .set({ usedBy: player.id, usedAt: sql`now()` })
        .where(eq(schema.invites.id, locked.id));
      await tx.insert(schema.auditLog).values({
        actorId: player.id,
        action: "invite.redeemed",
        entity: "invites",
        entityId: locked.id,
        data: { role: locked.role },
      });
    });
  } catch (err) {
    // Desfaz a conta de login para não sobrar usuário sem perfil.
    await admin.auth.admin.deleteUser(userId);
    if (err instanceof Error && err.message === "INVITE_GONE") {
      return {
        error: "Este convite acabou de ser usado. Peça um novo a um admin.",
      };
    }
    if (isUniqueViolation(err))
      return { fields: { nickname: "Esse nick já está em uso." } };
    console.error("redeemInvite", err);
    return { error: "Não foi possível concluir o cadastro. Tente de novo." };
  }

  if (needsConfirm) return finishWithConfirmation(email);

  const supabase = await createSupabaseServerClient();
  await supabase.auth.signInWithPassword({ email, password });
  redirect("/bem-vindo");
}

type SendResult = "sent" | "rate_limited" | "failed";

/** Pede ao Supabase o e-mail de confirmação (link leva a /auth/confirm). */
async function sendConfirmation(email: string): Promise<SendResult> {
  const supabase = await createSupabaseServerClient();
  const emailRedirectTo = `${await siteOrigin()}/auth/confirm?next=${CONFIRM_NEXT}`;
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo },
  });
  if (!error) return "sent";
  if (error.status === 429) return "rate_limited";
  console.error("sendConfirmation", error.status, error.code, error.message);
  return "failed";
}

async function finishWithConfirmation(email: string): Promise<never> {
  const sent = await sendConfirmation(email);
  const jar = await cookies();
  jar.set(PENDING_EMAIL_COOKIE, email, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
  redirect(sent === "sent" ? "/confirmar-email" : "/confirmar-email?envio=falhou");
}

/**
 * Refaz o cadastro de um convite cuja conta nunca confirmou o e-mail: troca
 * e-mail, senha e nick da mesma conta (o convite não é gasto de novo) e manda
 * outro link. Conta confirmada nunca passa por aqui.
 */
async function redoPendingSignup(
  pending: { inviteId: string; playerId: string; userId: string },
  data: { nickname: string; email: string; password: string },
): Promise<FormState> {
  const db = getDb();
  const taken = await db
    .select({ id: schema.players.id })
    .from(schema.players)
    .where(
      and(
        sql`lower(${schema.players.nickname}) = lower(${data.nickname})`,
        sql`${schema.players.id} <> ${pending.playerId}`,
      ),
    )
    .limit(1);
  if (taken.length) return { fields: { nickname: "Esse nick já está em uso." } };

  const admin = createSupabaseAdminClient();
  const updated = await admin.auth.admin.updateUserById(pending.userId, {
    email: data.email,
    password: data.password,
  });
  if (updated.error) {
    const msg = updated.error.message ?? "";
    if (/already|registered|exists/i.test(msg))
      return { fields: { email: "Já existe uma conta com esse e-mail." } };
    if (/password/i.test(msg))
      return { fields: { password: "Senha fraca demais. Tente outra." } };
    console.error("redoPendingSignup", msg);
    return { error: "Não foi possível refazer o cadastro agora. Tente de novo." };
  }
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(schema.players)
        .set({ nickname: data.nickname })
        .where(eq(schema.players.id, pending.playerId));
      await tx.insert(schema.auditLog).values({
        actorId: pending.playerId,
        action: "invite.signup_redone",
        entity: "invites",
        entityId: pending.inviteId,
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { fields: { nickname: "Esse nick já está em uso." } };
    throw err;
  }
  return finishWithConfirmation(data.email);
}

const RESENT =
  "Se essa conta estiver esperando confirmação, mandamos um link novo. Confira também o spam e a aba Promoções.";

/**
 * "Reenviar e-mail de confirmação". Resposta igual exista a conta ou não (o
 * Supabase também não diz), com freio por e-mail e por IP.
 */
export async function resendConfirmation(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const { email } = parsed.data;
  const db = getDb() as AnyDb;
  const ip = clientIp(await headers());
  const allowed = await takeResendSlot(db, email, ip).catch((e) => {
    console.error("takeResendSlot", e);
    return true;
  });
  if (!allowed)
    return {
      error: `Já mandamos vários e-mails. Espere ${RESEND_WINDOW_MIN} minutos e confira o spam antes de pedir outro.`,
      pendingEmail: email,
    };
  const sent = await sendConfirmation(email);
  if (sent === "rate_limited")
    return {
      error: "Muitos e-mails saindo agora. Espere um ou dois minutos e tente de novo.",
      pendingEmail: email,
    };
  if (sent === "failed")
    return {
      error: "Não conseguimos mandar o e-mail agora. Tente de novo daqui a pouco ou fale com um admin.",
      pendingEmail: email,
    };
  return { ok: RESENT, pendingEmail: email };
}
