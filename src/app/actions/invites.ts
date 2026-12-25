"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { withAuditTx } from "@/lib/audit";
import { requirePlayer } from "@/lib/auth";
import { assignableRoles } from "@/lib/permissions";
import type { AnyDb } from "@/lib/lobby-db";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { newInviteCode } from "@/lib/crypto";
import { siteOrigin } from "@/lib/site";
import { fieldErrors, inviteSchema } from "@/lib/validation";
import { recado, recadoErro } from "@/lib/recado";
import type { FormState } from "./types";

export async function createInvite(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const me = await requirePlayer("admin");
  const parsed = inviteSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { days, role, count } = parsed.data;
  // Admin convida jogador ou organizador; convite de admin só o superadmin.
  if (!assignableRoles(me.role).includes(role))
    return { fields: { role: "Você não pode convidar para esse papel." } };
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const codes = Array.from({ length: count }, () => newInviteCode());
  const db = getDb();
  await db.transaction(async (tx) => {
    const created = await tx
      .insert(schema.invites)
      .values(codes.map(({ hash }) => ({ codeHash: hash, role, createdBy: me.id, expiresAt })))
      .returning({ id: schema.invites.id });
    await tx.insert(schema.auditLog).values(
      created.map((invite) => ({
        actorId: me.id,
        action: "invite.created",
        entity: "invites",
        entityId: invite.id,
        data: { role, days, batch: count },
      })),
    );
  });

  revalidatePath("/admin/convites");
  // O código só existe neste link: o banco guarda apenas o hash.
  const origin = await siteOrigin();
  const links = codes.map(({ code }) => `${origin}/convite/${code}`);
  return {
    ok:
      count === 1
        ? "Convite criado. Copie o link agora, ele não aparece de novo."
        : `${count} convites criados. Copie os links agora, eles não aparecem de novo.`,
    link: links[0],
    links,
  };
}

export async function revokeInvite(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = String(form.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  const updated = await withAuditTx(
    getDb() as AnyDb,
    (tx) =>
      tx
        .update(schema.invites)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(schema.invites.id, id),
            isNull(schema.invites.usedAt),
            isNull(schema.invites.revokedAt),
          ),
        )
        .returning({ id: schema.invites.id }),
    (updated) =>
      updated.length > 0 && {
        actorId: me.id,
        action: "invite.revoked",
        entity: "invites",
        entityId: id,
      },
  );
  if (updated.length) await recado("Convite cancelado", { tom: "neutro" });
  else await recadoErro("Esse convite já foi usado ou cancelado.");
  revalidatePath("/admin/convites");
}

/**
 * Plano B do admin: marca como confirmado o e-mail de quem não recebeu o link
 * (ex.: e-mail fora do ar). Só para contas que ainda não confirmaram.
 */
export async function confirmEmailManually(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const playerId = String(form.get("playerId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(playerId)) return;
  const db = getDb();
  const [player] = await db
    .select({ userId: schema.players.userId })
    .from(schema.players)
    .where(eq(schema.players.id, playerId))
    .limit(1);
  if (!player?.userId) return;
  const { error } = await createSupabaseAdminClient().auth.admin.updateUserById(player.userId, {
    email_confirm: true,
  });
  if (error) {
    console.error("confirmEmailManually", error.message);
    await recadoErro("Não foi possível confirmar o e-mail agora. Tente de novo.");
    return;
  }
  await db.insert(schema.auditLog).values({
    actorId: me.id,
    action: "player.email_confirmed_by_admin",
    entity: "players",
    entityId: playerId,
  });
  await recado("E-mail confirmado");
  revalidatePath("/admin/convites");
}
