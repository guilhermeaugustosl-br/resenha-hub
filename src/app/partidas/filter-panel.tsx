"use client";

import { useId, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";

/** No celular os filtros ficam atrás de um botão, para as partidas aparecerem logo. */
export function FilterPanel({ initialOpen, children }: { initialOpen: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initialOpen);
  const id = useId();
  return (
    <div data-tour="filtro-partidas" className="painel">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center gap-2 rounded-cartao px-4 text-sm font-medium text-zinc-100 md:hidden"
      >
        <Icon name="busca" />
        Filtrar partidas
        <Icon name="seta" className={`ml-auto size-5 transition-transform duration-200 ease-saida motion-reduce:transition-none ${open ? "rotate-90" : ""}`} />
      </button>
      <div id={id} className={open ? "" : "max-md:hidden"}>
        {children}
      </div>
    </div>
  );
}
