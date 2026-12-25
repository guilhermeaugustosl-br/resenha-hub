"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { withAuditTx } from "@/lib/audit";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { closeSeasonTx, openSeasonTx } from "@/lib/seasons-db";
import { recado } from "@/lib/recado";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const back = (msg: string) =>
  redirect(`/temporadas?aviso=${encodeURIComponent(msg)}`);

export async function openSeason(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const name = String(form.get("name") ?? "");
  const adopt = form.get("adopt") === "on";
  const r = await withAuditTx(
    getDb() as AnyDb,
    (tx) => openSeasonTx(tx, name, adopt),
    (r) =>
      r.ok && {
        actorId: me.id,
        action: "season.opened",
        entity: "seasons",
        entityId: r.id ?? null,
        data: { name, adopt },
      },
  );
  if (!r.ok) back(r.error);
  revalidatePath("/temporadas");
  back("Temporada aberta. As partidas encerradas a partir de agora contam nela.");
}

export async function closeSeason(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) return;
  if (form.get("confirm") !== "on")
    back("Marque a caixa de confirmação para encerrar a temporada.");
  const r = await withAuditTx(
    getDb() as AnyDb,
    (tx) => closeSeasonTx(tx, id),
    (r) =>
      r.ok && {
        actorId: me.id,
        action: "season.closed",
        entity: "seasons",
        entityId: id,
        data: { championId: r.championId ?? null },
      },
  );
  if (!r.ok) back(r.error);
  revalidatePath("/temporadas");
  await recado("Temporada encerrada");
  redirect(`/temporadas/${id}`);
}
