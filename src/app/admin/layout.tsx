import type { ReactNode } from "react";
import { requirePlayer } from "@/lib/auth";
import { adminTabsFor } from "@/lib/admin-tabs";
import { roleLabel } from "@/lib/permissions";
import { AdminTabs } from "./admin-tabs";

/** Gerenciamento interno: tudo que é de organizador, admin e superadmin num lugar só. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const me = await requirePlayer("organizer");
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="font-display text-xs font-semibold uppercase tracking-[0.2em] text-amber-500">
            Gerenciamento interno
          </p>
          <p className="text-sm text-zinc-500">
            Você entra como <strong className="text-zinc-300">{roleLabel[me.role]}</strong>.
          </p>
        </div>
      </div>
      <AdminTabs tabs={adminTabsFor(me.role)} />
      {children}
    </div>
  );
}
