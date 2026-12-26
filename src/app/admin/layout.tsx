import type { ReactNode } from "react";
import { Alert } from "@/components/ui";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { BACKUP_LATE_HOURS, backupLate } from "@/lib/backup";
import type { AnyDb } from "@/lib/lobby-db";
import { adminTabsFor } from "@/lib/admin-tabs";
import { hasRole, roleLabel } from "@/lib/permissions";
import { AdminTabs } from "./admin-tabs";

/** Gerenciamento interno: tudo que é de organizador, admin e superadmin num lugar só. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const me = await requirePlayer("organizer");
  const late = hasRole(me.role, "admin") && (await backupLate(getDb() as AnyDb));
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-zinc-400">
        <span className="font-semibold text-amber-300">Gerenciamento interno</span> · você entra como{" "}
        <strong className="text-zinc-100">{roleLabel[me.role]}</strong>
      </p>
      <AdminTabs tabs={adminTabsFor(me.role)} />
      {late && (
        <Alert kind="error">
          O banco está sem backup novo há mais de {BACKUP_LATE_HOURS} horas. Avise quem cuida do site.
        </Alert>
      )}
      {children}
    </div>
  );
}
