"use client";

import { useState, type ReactNode } from "react";
import { CHIP_ROW, chipClass } from "@/components/data";

const GROUPS = [
  ["geral", "Geral"],
  ["duelo", "Duelo"],
  ["extras", "Extras"],
] as const;

/**
 * No celular o placar dos jogadores mostra um grupo de colunas por vez, sem arrastar a tabela.
 * As células leem o grupo pelo `data-grupo` (ver `COL` em page.tsx). No computador aparece tudo.
 */
export function ColumnGroups({ chips, children }: { chips: boolean; children: ReactNode }) {
  const [group, setGroup] = useState<(typeof GROUPS)[number][0]>("geral");
  return (
    <div data-grupo={group} className="group/col flex flex-col gap-4">
      {chips && (
        <div role="group" aria-label="Colunas do placar" className={`${CHIP_ROW} md:hidden`}>
          {GROUPS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={group === key} onClick={() => setGroup(key)} className={chipClass(group === key)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}
