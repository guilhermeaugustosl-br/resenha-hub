"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { copyAgendaToTomorrow, saveAgendaVotes } from "@/app/actions/agenda";
import { Empty } from "@/components/data";
import { Alert, Button } from "@/components/ui";
import { AGENDA, hourLabel, hoursText, viewHours, type HourFilter } from "@/lib/agenda";
import type { AgendaHour } from "@/lib/agenda-db";
import { draftKey, forgetHours } from "./draft";
import { HourFilters, type View } from "./hour-filters";
import { HourCard } from "./hour-card";
import { MyDay } from "./my-day";
import { openLobbyHref, OrganizerPanel } from "./organizer-panel";

/** Filtro e ordem escolhidos: valem ao trocar de dia. Só no navegador. */
let lastView: View = { filter: "todos", popularFirst: false };

const EMPTY: Record<HourFilter, string> = {
  todos: "",
  meus: "Você não marcou nenhum horário neste dia.",
  prontos: `Nenhum horário chegou a ${AGENDA.minPlayers} interessados neste dia.`,
};

type Change = { mark?: number[]; unmark?: number[] };

/**
 * Agenda do dia: resumo pessoal com a grade de escolha, central do organizador e a lista
 * de horários, com um cartão aberto por vez. Tudo lê
 * o mesmo estado, então um toque atualiza os números juntos, antes do servidor.
 */
export function AgendaList({
  day,
  hours,
  meId,
  canOpenLobby,
  min,
  past,
  todayHours,
}: {
  day: string;
  hours: AgendaHour[];
  meId: string;
  canOpenLobby: boolean;
  min: number;
  past: boolean;
  /** Meus horários de hoje, só quando a página mostra amanhã. */
  todayHours: number[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | "all" | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [view, setViewState] = useState(lastView);
  const setView = (v: View) => {
    lastView = v;
    setViewState(v);
  };
  const [, startTransition] = useTransition();
  const [optimistic, setMarks] = useOptimistic(hours, (state, change: Change) =>
    state.map((h) => {
      const marked = change.mark?.includes(h.hour) ?? false;
      if (!h.open || h.iVoted === marked || (!marked && !change.unmark?.includes(h.hour))) return h;
      const voters = marked
        ? [...h.voters, { id: meId, nickname: "Você", avatarUrl: null }]
        : h.voters.filter((v) => v.id !== meId);
      return { ...h, iVoted: marked, voters, count: voters.length };
    }),
  );

  // O aviso do organizador traz o horário no endereço (#20h): já abre nele.
  useEffect(() => {
    const read = () => {
      const hour = hours.find((h) => `#${hourLabel(h.hour)}` === window.location.hash)?.hour;
      if (hour === undefined) return;
      setView({ filter: "todos", popularFirst: false });
      setExpanded(hour);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
    // Só ao chegar na página ou trocar de âncora, não a cada atualização dos votos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Fechar o cartão de cima puxaria a lista: segura no lugar o que a pessoa tocou. */
  const expand = (hour: number, button: HTMLElement) => {
    const before = button.getBoundingClientRect().top;
    flushSync(() => setExpanded((e) => (e === hour ? null : hour)));
    window.scrollBy({ top: button.getBoundingClientRect().top - before, behavior: "instant" });
  };

  // O aviso de erro fica no alto e o toque pode ter sido lá embaixo: leva a pessoa até ele.
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: "nearest" });
  }, [error]);

  /** Mostra a mudança na hora e grava. Termina quando o servidor respondeu. */
  const run = (what: number | "all", change: Change, action: () => Promise<{ error?: string }>) =>
    new Promise<void>((resolve) => {
      setError(null);
      setBusy(what);
      startTransition(async () => {
        setMarks(change);
        try {
          const r = await action();
          if (r.error) setError(r.error);
          else forgetHours(draftKey(meId, day), [...(change.mark ?? []), ...(change.unmark ?? [])]);
        } catch (e) {
          // Sessão caiu: deixa o Next levar para o login.
          unstable_rethrow(e);
          // A marcação volta sozinha ao que estava; a página continua no lugar.
          setError("Não deu para falar com o site. Confira a internet e tente de novo.");
        }
        setBusy(null);
        resolve();
      });
    });

  const shown = viewHours(optimistic, view.filter, view.popularFirst);
  const toCopy = todayHours.filter((hour) => optimistic.some((h) => h.hour === hour && h.open && !h.iVoted));

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div ref={alert} className="scroll-mt-24">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <MyDay
        day={day}
        meId={meId}
        hours={optimistic}
        past={past}
        busy={busy !== null}
        onSave={(mark, unmark) => run("all", { mark, unmark }, () => saveAgendaVotes(day, mark, unmark))}
      />
      {toCopy.length > 0 && (
        <section
          aria-label="Copiar horários de hoje"
          className="painel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm text-zinc-100">
            {toCopy.length === todayHours.length ? "Você marcou" : "Você também marcou"} <strong>{hoursText(toCopy)}</strong> hoje. Quer
            repetir {toCopy.length === 1 ? "esse horário" : "esses horários"} amanhã?
          </p>
          <Button
            type="button"
            variant="secundario"
            className="shrink-0"
            disabled={busy !== null}
            onClick={() => run("all", { mark: toCopy }, () => copyAgendaToTomorrow(day, toCopy))}
          >
            Copiar para amanhã
          </Button>
        </section>
      )}
      {canOpenLobby && !past && <OrganizerPanel day={day} hours={optimistic} />}
      <HourFilters hours={optimistic} view={view} onChange={setView} />
      {shown.length === 0 && <Empty>{EMPTY[view.filter]}</Empty>}
      <ul className="flex flex-col gap-2 [overflow-anchor:none]">
        {shown.map((h) => (
          <HourCard
            key={h.hour}
            h={h}
            me={meId}
            min={min}
            expanded={expanded === h.hour}
            openHref={canOpenLobby ? openLobbyHref(day, h.hour) : null}
            onExpand={(button) => expand(h.hour, button)}
            pending={busy === "all" || busy === h.hour}
            onToggle={() => {
              // Diz o estado pedido em vez de alternar: numa tela atrasada, "Marcar" nunca desmarca.
              const [mark, unmark] = h.iVoted ? [[], [h.hour]] : [[h.hour], []];
              void run(h.hour, { mark, unmark }, () => saveAgendaVotes(day, mark, unmark));
            }}
          />
        ))}
      </ul>
    </div>
  );
}
