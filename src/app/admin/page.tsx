import { redirect } from "next/navigation";
import { requirePlayer } from "@/lib/auth";
import { adminTabsFor } from "@/lib/admin-tabs";

export const metadata = { title: "Gerenciamento interno · RESENHA HUB" };

/** Abre a primeira aba que o papel da pessoa enxerga. */
export default async function AdminHome() {
  const me = await requirePlayer("organizer");
  redirect(adminTabsFor(me.role)[0]?.href ?? "/");
}
