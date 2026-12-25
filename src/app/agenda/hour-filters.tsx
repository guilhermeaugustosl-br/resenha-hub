"use client";

import { chipClass } from "@/components/data";
import { Icon } from "@/components/icons";
import { viewHours, type HourFilter } from "@/lib/agenda";
import type { AgendaHour } from "@/lib/agenda-db";

export type View = { filter: HourFilter; popularFirst: boolean };

const OPTIONS: { id: HourFilter; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "meus", label: "Meus" },
  { id: "prontos", label: "Prontos" },
];

/** Título da lista, com a ordem e os filtros. Só mudam a vista, sem ir ao servidor. */
export function HourFilters({ hours, view, onChange }: { hours: AgendaHour[]; view: View; onChange: (v: View) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="section-title text-xl">Horários</h2>
        <button
          type="button"
          aria-pressed={view.popularFirst}
          onClick={() => onChange({ ...view, popularFirst: !view.popularFirst })}
          className={`flex min-h-11 items-center gap-1.5 text-sm font-medium ${view.popularFirst ? "text-amber-300" : "text-zinc-300 hover:text-zinc-100"}`}
        >
          <Icon name="podio" className="size-4" />
          Mais procurados
        </button>
      </div>
      <div role="group" aria-label="Filtrar horários" className="grid grid-cols-3 gap-2">
        {OPTIONS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={view.filter === id}
            onClick={() => onChange({ ...view, filter: id })}
            className={`${chipClass(view.filter === id)} gap-1.5 px-2!`}
          >
            {label} <span className="tabular-nums opacity-80">{viewHours(hours, id).length}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
