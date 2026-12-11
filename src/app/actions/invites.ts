"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { newInviteCode } from "@/lib/crypto";
import { siteOrigin } from "@/lib/site";
import { fieldErrors, inviteSchema } from "@/lib/validation";
import type { FormState } from "./types";

export async function createInvite(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const me = await requirePlayer("admin");
  const parsed = inviteSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { code, hash } = newInviteCode();
  const expiresAt = new Date(
    Date.now() + parsed.data.days * 24 * 60 * 60 * 1000,
  );
  const db = getDb();
  const [invite] = await db
    .insert(schema.invites)
    .values({
      codeHash: hash,
      role: parsed.data.role,
      createdBy: me.id,
      expiresAt,
    })
    .returning({ id: schema.invites.id });
  await db.insert(schema.auditLog).values({
    actorId: me.id,
    action: "invite.created",
    entity: "invites",
    entityId: invite.id,
    data: { role: parsed.data.role, days: parsed.data.days },
  });

  revalidatePath("/admin/convites");
  // O código só existe neste link: o banco guarda apenas o hash.
  return {
    ok: "Convite criado. Copie o link agora, ele não aparece de novo.",
    link: `${await siteOrigin()}/convite/${code}`,
  };
}

export async function revokeInvite(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = String(form.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  const db = getDb();
  const updated = await db
    .update(schema.invites)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(schema.invites.id, id),
        isNull(schema.invites.usedAt),
        isNull(schema.invites.revokedAt),
      ),
    )
    .returning({ id: schema.invites.id });
  if (updated.length) {
    await db
      .insert(schema.auditLog)
      .values({
        actorId: me.id,
        action: "invite.revoked",
        entity: "invites",
        entityId: id,
      });
  }
  revalidatePath("/admin/convites");
}
