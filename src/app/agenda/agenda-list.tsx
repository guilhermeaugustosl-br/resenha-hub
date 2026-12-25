"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { copyAgendaToTomorrow, setAllAgendaVotes, toggleAgendaVote } from "@/app/actions/agenda";
import { Alert, Button } from "@/components/ui";
import { hourLabel, hoursText } from "@/lib/agenda";
import type { AgendaHour } from "@/lib/agenda-db";
import { HourCard } from "./hour-card";
import { MyDay } from "./my-day";
import { OrganizerPanel } from "./organizer-panel";

/**
 * Agenda do dia: resumo pessoal, ações em lote, painel do organizador e a lista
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
  const [, startTransition] = useTransition();
  const [optimistic, setMarks] = useOptimistic(hours, (state, change: { hours: number[]; marked: boolean }) =>
    state.map((h) => {
      if (!h.open || !change.hours.includes(h.hour) || h.iVoted === change.marked) return h;
      const voters = change.marked
        ? [...h.voters, { id: meId, nickname: "Você", avatarUrl: null }]
        : h.voters.filter((v) => v.id !== meId);
      return { ...h, iVoted: change.marked, voters, count: voters.length };
    }),
  );

  // O aviso do organizador traz o horário no endereço (#20h): já abre nele.
  useEffect(() => {
    const read = () => {
      const hour = hours.find((h) => `#${hourLabel(h.hour)}` === window.location.hash)?.hour;
      if (hour !== undefined) setExpanded(hour);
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

  const run = (what: number | "all", change: { hours: number[]; marked: boolean }, action: () => Promise<{ error?: string }>) => {
    setError(null);
    setBusy(what);
    startTransition(async () => {
      setMarks(change);
      try {
        const r = await action();
        if (r.error) setError(r.error);
      } catch (e) {
        // Sessão caiu: deixa o Next levar para o login.
        unstable_rethrow(e);
        // A marcação volta sozinha ao que estava; a página continua no lugar.
        setError("Não deu para falar com o site. Confira a internet e tente de novo.");
      }
      setBusy(null);
    });
  };

  const toCopy = todayHours.filter((hour) => optimistic.some((h) => h.hour === hour && h.open && !h.iVoted));

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <Alert kind="error">{error}</Alert>
      )}
      <MyDay
        hours={optimistic}
        past={past}
        busy={busy !== null}
        onSetAll={(marked) => run("all", { hours: optimistic.map((h) => h.hour), marked }, () => setAllAgendaVotes(day, marked))}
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
            onClick={() => run("all", { hours: toCopy, marked: true }, () => copyAgendaToTomorrow(day, toCopy))}
          >
            Copiar para amanhã
          </Button>
        </section>
      )}
      {canOpenLobby && !past && <OrganizerPanel day={day} hours={optimistic} />}
      <ul className="flex flex-col gap-2 [overflow-anchor:none]">
        {optimistic.map((h) => (
          <HourCard
            key={h.hour}
            h={h}
            me={meId}
            min={min}
            expanded={expanded === h.hour}
            onExpand={(button) => expand(h.hour, button)}
            pending={busy === "all" || busy === h.hour}
            onToggle={() => run(h.hour, { hours: [h.hour], marked: !h.iVoted }, () => toggleAgendaVote(day, h.hour))}
          />
        ))}
      </ul>
    </div>
  );
}
