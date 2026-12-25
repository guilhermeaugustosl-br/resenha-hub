import type { ReactNode } from "react";
import { requirePlayer } from "@/lib/auth";
import { adminTabsFor } from "@/lib/admin-tabs";
import { roleLabel } from "@/lib/permissions";
import { AdminTabs } from "./admin-tabs";

/** Gerenciamento interno: tudo que é de organizador, admin e superadmin num lugar só. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const me = await requirePlayer("organizer");
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-zinc-400">
        <span className="font-semibold text-amber-300">Gerenciamento interno</span> · você entra como{" "}
        <strong className="text-zinc-100">{roleLabel[me.role]}</strong>
      </p>
      <AdminTabs tabs={adminTabsFor(me.role)} />
      {children}
    </div>
  );
}
