"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { closeSeasonTx, openSeasonTx } from "@/lib/seasons-db";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function audit(actorId: string, action: string, entityId: string | null, data?: Record<string, unknown>) {
  await getDb()
    .insert(schema.auditLog)
    .values({ actorId, action, entity: "seasons", entityId, data });
}

const back = (msg: string) =>
  redirect(`/temporadas?aviso=${encodeURIComponent(msg)}`);

export async function openSeason(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const name = String(form.get("name") ?? "");
  const adopt = form.get("adopt") === "on";
  const r = await openSeasonTx(getDb() as AnyDb, name, adopt);
  if (!r.ok) back(r.error);
  await audit(me.id, "season.opened", r.ok ? (r.id ?? null) : null, { name, adopt });
  revalidatePath("/temporadas");
  back("Temporada aberta. As partidas encerradas a partir de agora contam nela.");
}

export async function closeSeason(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) return;
  if (form.get("confirm") !== "on")
    back("Marque a caixa de confirmação para encerrar a temporada.");
  const r = await closeSeasonTx(getDb() as AnyDb, id);
  if (!r.ok) back(r.error);
  await audit(me.id, "season.closed", id, {
    championId: r.ok ? r.championId : null,
  });
  revalidatePath("/temporadas");
  redirect(`/temporadas/${id}`);
}
