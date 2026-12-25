"use client";

import { useEffect, useState } from "react";
import { Button, Panel } from "@/components/ui";
import { AGENDA, hourLabel, hoursText, mySummary } from "@/lib/agenda";
import type { AgendaHour } from "@/lib/agenda-db";
import { draftKey, forgetHours, setDraft, useDraft } from "./draft";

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
  /** Termina quando o servidor respondeu, tendo gravado ou não. */
  onSave: (mark: number[], unmark: number[]) => Promise<void>;
}) {
  const key = draftKey(meId, day);
  const draft = useDraft(key);
  const [saving, setSaving] = useState(false);

  const open = hours.filter((h) => h.open);
  const wanted = (h: AgendaHour) => (h.open ? (draft[h.hour] ?? h.iVoted) : h.iVoted);
  // Só o que difere do salvo.
  const mark = open.filter((h) => wanted(h) && !h.iVoted).map((h) => h.hour);
  const unmark = open.filter((h) => !wanted(h) && h.iVoted).map((h) => h.hour);
  const changes = mark.length + unmark.length;
  // Escolha que o relógio atropelou: não dá mais para salvar, e a pessoa precisa saber.
  const lost = past ? [] : hours.filter((h) => !h.open && h.hour in draft && draft[h.hour] !== h.iVoted).map((h) => h.hour);

  useEffect(() => {
    if (!changes) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changes]);

  /** Guarda só o que difere do salvo: voltar atrás num toque não vira um pedido escondido. */
  const choose = (targets: AgendaHour[], marked: boolean) => {
    const next = { ...draft };
    for (const h of targets) {
      if (h.iVoted === marked) delete next[h.hour];
      else next[h.hour] = marked;
    }
    setDraft(key, next);
  };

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

      {lost.length > 0 && (
        <div role="status" className="flex items-center gap-2 rounded-controle border border-amber-700 bg-zinc-950/60 py-1 pr-1 pl-3 text-sm text-zinc-100">
          <p className="min-w-0 flex-1 py-1">
            <strong>{hoursText(lost)}</strong> {lost.length === 1 ? "fechou" : "fecharam"} antes de você salvar. Essa escolha não foi gravada.
          </p>
          <Button type="button" variant="leve" className="px-3!" onClick={() => forgetHours(key, lost)}>
            Entendi
          </Button>
        </div>
      )}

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
                  onClick={() => choose([h], !on)}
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
            <Button type="button" variant="leve" className="px-3!" disabled={busy || open.every(wanted)} onClick={() => choose(open, true)}>
              Todos
            </Button>
            <Button type="button" variant="leve" className="px-3!" disabled={busy || !open.some(wanted)} onClick={() => choose(open, false)}>
              Limpar
            </Button>
          </div>
        </>
      )}

      {/* Presa embaixo da tela: o que falta salvar não some quando a pessoa rola a lista. */}
      {(changes > 0 || saving) && (
        <div
          role="region"
          aria-label="Mudanças não salvas"
          data-barra-fixa
          className="fixed inset-x-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-30 border-t border-amber-700 bg-zinc-900 px-4 py-3 md:bottom-0"
        >
          <div className="mx-auto flex max-w-xl items-center gap-2">
            <p role="status" className="min-w-0 flex-1 text-sm leading-tight text-zinc-100">
              {saving ? (
                "Salvando…"
              ) : (
                <>
                  <strong>{changes === 1 ? "1 mudança" : `${changes} mudanças`}</strong> sem salvar
                </>
              )}
            </p>
            <Button type="button" variant="leve" className="px-3!" disabled={busy} onClick={() => setDraft(key, {})}>
              Descartar
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                // Se não gravou, a seleção continua aqui para tentar de novo.
                setSaving(true);
                await onSave(mark, unmark);
                setSaving(false);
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
