"use client";

import { useRef, useState } from "react";
import { Button, Panel } from "@/components/ui";
import { hoursText, mySummary } from "@/lib/agenda";
import type { AgendaHour } from "@/lib/agenda-db";

/** Resumo pessoal do dia e as ações em lote (marcar/desmarcar todos). */
export function MyDay({
  hours,
  past,
  busy,
  onSetAll,
}: {
  hours: AgendaHour[];
  past: boolean;
  busy: boolean;
  onSetAll: (marked: boolean) => void;
}) {
  const [asking, setAsking] = useState<"mark" | "unmark" | null>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const open = hours.filter((h) => h.open);
  const toMark = open.filter((h) => !h.iVoted).map((h) => h.hour);
  const toUnmark = open.filter((h) => h.iVoted).map((h) => h.hour);

  /** O botão tocado some: o foco vai para o resumo, que diz como ficou. */
  const close = () => {
    setAsking(null);
    summary.current?.focus();
  };
  const run = (marked: boolean) => {
    close();
    onSetAll(marked);
  };
  /** Mudar um horário só é igual a tocar nele; com dois ou mais, pergunta antes. */
  const ask = (kind: "mark" | "unmark") => {
    if ((kind === "mark" ? toMark : toUnmark).length > 1) setAsking(kind);
    else run(kind === "mark");
  };
  const target = asking === "mark" ? toMark : toUnmark;

  return (
    <Panel aria-label="Meus horários" className="flex flex-col gap-3">
      <div>
        <p ref={summary} tabIndex={-1} role="status" className="font-semibold text-zinc-100 outline-none">
          {mySummary(hours.filter((h) => h.iVoted).map((h) => h.hour), past)}
        </p>
        {!past && (
          <p className="mt-1 text-sm text-zinc-300">Marcar não garante vaga: a vaga é de quem entra no lobby quando ele abrir.</p>
        )}
      </div>
      {open.length > 0 && !(asking && target.length) && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secundario" className="flex-auto px-2!" disabled={busy || !toMark.length} onClick={() => ask("mark")}>
            Marcar todos
          </Button>
          <Button type="button" variant="leve" className="flex-auto px-2!" disabled={busy || !toUnmark.length} onClick={() => ask("unmark")}>
            Desmarcar todos
          </Button>
        </div>
      )}
      {asking && target.length > 0 && (
        <div role="group" aria-label="Confirmar" className="flex flex-col gap-3 rounded-controle border border-linha-campo p-3">
          <p className="text-sm text-zinc-100">
            {asking === "mark" ? "Marcar" : "Desmarcar"} {hoursText(target)}?
            {asking === "unmark" && " Se marcar de novo, vale a hora da nova marcação."}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant={asking === "mark" ? "principal" : "perigo"} disabled={busy} onClick={() => run(asking === "mark")}>
              {asking === "mark" ? "Sim, marcar" : "Sim, desmarcar"}
            </Button>
            <Button type="button" variant="leve" autoFocus onClick={close}>
              Voltar
            </Button>
          </div>
        </div>
      )}
    </Panel>
  );
}
