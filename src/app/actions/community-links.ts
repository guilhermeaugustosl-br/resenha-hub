"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { auditTx } from "@/lib/audit";
import { requirePlayer } from "@/lib/auth";
import { communityLinkSchema } from "@/lib/community-links";
import type { AnyDb } from "@/lib/lobby-db";
import { fieldErrors } from "@/lib/validation";
import { recado } from "@/lib/recado";
import type { FormState } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function refresh() {
  revalidatePath("/comunidade");
  revalidatePath("/admin/comunidade");
}

/** Cria (sem id) ou edita (com id) um item. Só admin. Não grava senha/valor no audit_log. */
export async function saveCommunityLink(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer("admin");
  const id = String(form.get("id") ?? "");
  if (id && !UUID.test(id)) return { error: "Item inválido." };
  const parsed = communityLinkSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const d = parsed.data;
  const t = schema.communityLinks;

  const saved = await getDb().transaction(async (tr) => {
    const tx = tr as AnyDb;
    const values = { ...d, updatedBy: me.id, updatedAt: new Date() };
    const [row] = id
      ? await tx.update(t).set(values).where(eq(t.id, id)).returning({ id: t.id })
      : await tx.insert(t).values(values).returning({ id: t.id });
    if (!row) return false;
    await auditTx(tx, {
      actorId: me.id,
      action: id ? "community_link.updated" : "community_link.created",
      entity: "community_links",
      entityId: row.id,
      data: { section: d.section, kind: d.kind, label: d.label },
    });
    return true;
  });
  if (!saved) return { error: "Esse item não existe mais. Recarregue a página." };
  refresh();
  return { ok: id ? "Salvo." : "Adicionado." };
}

export async function deleteCommunityLink(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) return;
  const t = schema.communityLinks;
  await getDb().transaction(async (tr) => {
    const tx = tr as AnyDb;
    const [row] = await tx.delete(t).where(eq(t.id, id)).returning({ label: t.label, section: t.section });
    if (!row) return;
    await auditTx(tx, {
      actorId: me.id,
      action: "community_link.deleted",
      entity: "community_links",
      entityId: id,
      data: { section: row.section, label: row.label },
    });
  });
  await recado("Item apagado", { tom: "neutro" });
  refresh();
}
