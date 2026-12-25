"use client";

import { useEffect, useState } from "react";
import { Button, Panel } from "@/components/ui";
import { AGENDA, hourLabel, mySummary } from "@/lib/agenda";
import type { AgendaHour } from "@/lib/agenda-db";

/** O que a pessoa quer em cada horário, só onde ela tocou. */
type Draft = Record<number, boolean>;

/** Seleção ainda não salva, por pessoa e dia: trocar de dia e voltar não perde. Só no navegador. */
const drafts = new Map<string, Draft>();

const GOLD = "border-amber-500 bg-linear-to-b from-amber-400 to-amber-500 text-zinc-950";
const NEUTRAL = "border-zinc-700 bg-zinc-950/60 text-zinc-100 not-disabled:hover:border-linha-campo";

/**
 * Meus horários do dia: resumo do que está salvo e a grade para escolher vários
 * de uma vez. Tocar na grade só muda a seleção; quem grava é o "Salvar".
 */
export function MyDay({
  day,
  meId,
  hours,
  past,
  busy,
  onSave,
}: {
  day: string;
  meId: string;
  hours: AgendaHour[];
  past: boolean;
  busy: boolean;
  /** Devolve se gravou. */
  onSave: (mark: number[], unmark: number[]) => Promise<boolean>;
}) {
  const key = `${meId}:${day}`;
  const [draft, setDraftState] = useState<Draft>(() => drafts.get(key) ?? {});
  const setDraft = (d: Draft) => {
    drafts.set(key, d);
    setDraftState(d);
  };

  const open = hours.filter((h) => h.open);
  const wanted = (h: AgendaHour) => (h.open ? (draft[h.hour] ?? h.iVoted) : h.iVoted);
  // Só o que difere do salvo. Horário que fechou ou que já ficou como pedido sai sozinho.
  const mark = open.filter((h) => wanted(h) && !h.iVoted).map((h) => h.hour);
  const unmark = open.filter((h) => !wanted(h) && h.iVoted).map((h) => h.hour);
  const changes = mark.length + unmark.length;

  useEffect(() => {
    if (!changes) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changes]);

  const setAll = (marked: boolean) => setDraft(Object.fromEntries(open.map((h) => [h.hour, marked])));

  return (
    <Panel aria-label="Meus horários" className="flex flex-col gap-3">
      <div>
        <p role="status" className="font-semibold text-zinc-100">
          {mySummary(hours.filter((h) => h.iVoted).map((h) => h.hour), past)}
        </p>
        {!past && (
          <p className="mt-1 text-sm text-zinc-300">Marcar não garante vaga: a vaga é de quem entra no lobby quando ele abrir.</p>
        )}
      </div>

      {open.length > 0 && (
        <>
          <div role="group" aria-label="Escolher horários" className="grid grid-cols-3 gap-2 sm:grid-cols-9 sm:gap-1.5">
            {hours.map((h) => {
              const on = wanted(h);
              const changed = h.open && on !== h.iVoted;
              return (
                <button
                  key={h.hour}
                  type="button"
                  aria-pressed={on}
                  disabled={!h.open || busy}
                  onClick={() => setDraft({ ...draft, [h.hour]: !on })}
                  className={`aperta relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-controle border-2 ${on ? GOLD : NEUTRAL} ${
                    h.open ? "" : "opacity-45"
                  } disabled:cursor-not-allowed`}
                >
                  <span className="font-display text-xl leading-none font-bold tabular-nums">{hourLabel(h.hour)}</span>{" "}
                  <span className={`text-meta leading-none tabular-nums ${on ? "" : "text-zinc-400"}`}>
                    {h.open ? `${h.count}/${AGENDA.minPlayers}` : "fechado"}
                  </span>
                  {changed && (
                    <>
                      <span aria-hidden className="absolute -top-1 -right-1 size-3 rounded-full border-2 border-zinc-950 bg-cream" />
                      <span className="sr-only">, não salvo</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
          <div className="-mb-2 flex justify-between gap-2">
            <Button type="button" variant="leve" className="px-3!" disabled={busy || open.every(wanted)} onClick={() => setAll(true)}>
              Todos
            </Button>
            <Button type="button" variant="leve" className="px-3!" disabled={busy || !open.some(wanted)} onClick={() => setAll(false)}>
              Limpar
            </Button>
          </div>
        </>
      )}

      {/* Presa embaixo da tela: o que falta salvar não some quando a pessoa rola a lista. */}
      {changes > 0 && (
        <div
          role="region"
          aria-label="Mudanças não salvas"
          className="fixed inset-x-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-30 border-t border-amber-700 bg-zinc-900 px-4 py-3 md:bottom-0"
        >
          <div className="mx-auto flex max-w-xl items-center gap-2">
            <p role="status" className="min-w-0 flex-1 text-sm leading-tight text-zinc-100">
              <strong>{changes === 1 ? "1 mudança" : `${changes} mudanças`}</strong> sem salvar
            </p>
            <Button type="button" variant="leve" className="px-3!" disabled={busy} onClick={() => setDraft({})}>
              Descartar
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                // Se não gravou, a seleção continua aqui para tentar de novo.
                if (await onSave(mark, unmark)) setDraft({});
              }}
            >
              Salvar
            </Button>
          </div>
        </div>
      )}
    </Panel>
  );
}
