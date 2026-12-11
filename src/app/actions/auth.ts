"use server";

import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, schema } from "@/db";
import { hashInviteCode } from "@/lib/crypto";
import { isUniqueViolation } from "@/lib/db-errors";
import type { AnyDb } from "@/lib/lobby-db";
import {
  clearLoginFailures,
  clientIp,
  LOGIN_WINDOW_MIN,
  loginAllowed,
  recordLoginFailure,
} from "@/lib/login-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fieldErrors, loginSchema, signupSchema } from "@/lib/validation";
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
  if (!invite)
    return { error: "Este convite não vale mais. Peça um novo a um admin." };

  const taken = await db
    .select({ id: schema.players.id })
    .from(schema.players)
    .where(sql`lower(${schema.players.nickname}) = lower(${nickname})`)
    .limit(1);
  if (taken.length)
    return { fields: { nickname: "Esse nick já está em uso." } };

  // 1) Conta de login. O cadastro público está desligado; só o servidor cria contas.
  const admin = createSupabaseAdminClient();
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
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
        .values({ userId, nickname, role: locked.role })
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

  const supabase = await createSupabaseServerClient();
  await supabase.auth.signInWithPassword({ email, password });
  redirect("/bem-vindo");
}
