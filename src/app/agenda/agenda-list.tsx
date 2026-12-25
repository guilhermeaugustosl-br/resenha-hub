"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { copyAgendaToTomorrow, setAllAgendaVotes, toggleAgendaVote } from "@/app/actions/agenda";
import { Icon } from "@/components/icons";
import { Alert, Button } from "@/components/ui";
import { hoursText, interestText } from "@/lib/agenda";
import type { AgendaHour, AgendaVoter } from "@/lib/agenda-db";
import { lobbyCta, LobbyState, myPlaceText } from "./lobby-state";
import { MyDay } from "./my-day";
import { OrganizerPanel } from "./organizer-panel";

function Avatar({ v }: { v: AgendaVoter }) {
  const cls = "size-7 rounded-full ring-2 ring-zinc-900";
  return v.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={v.avatarUrl} alt="" className={`${cls} object-cover`} loading="lazy" />
  ) : (
    <span className={`${cls} flex items-center justify-center bg-zinc-700 font-display text-meta font-bold text-zinc-100 uppercase`}>
      {v.nickname.slice(0, 1)}
    </span>
  );
}

function HourRow({
  h,
  me,
  min,
  pending,
  onToggle,
}: {
  h: AgendaHour;
  me: string;
  min: number;
  pending: boolean;
  onToggle: () => void;
}) {
  const [showNames, setShowNames] = useState(false);
  const reached = h.count >= min;
  const pct = Math.min(100, (h.count / min) * 100);
  const closed = !h.open;
  const label = `${h.hour}h`;
  const place = h.lobby && myPlaceText(h.lobby);

  return (
    <li id={label} className={`painel scroll-mt-24 p-3 ${h.iVoted ? "border-amber-700!" : ""}`}>
      <div className={`flex items-center gap-3 ${closed ? "opacity-60" : ""}`}>
        <button
          type="button"
          onClick={onToggle}
          disabled={closed || pending}
          aria-pressed={h.iVoted}
          aria-label={h.iVoted ? `Desmarcar ${label}` : `Marcar ${label}`}
          className={`aperta flex size-11 shrink-0 items-center justify-center rounded-controle border-2 ${
            h.iVoted
              ? "border-amber-500 bg-amber-500 text-zinc-950"
              : "border-linha-campo text-transparent hover:border-amber-500 active:bg-amber-500/20"
          } disabled:cursor-not-allowed`}
        >
          <Icon key={String(h.iVoted)} name="ok" className={`size-6 ${h.iVoted ? "chega" : ""}`} />
        </button>

        <button
          type="button"
          onClick={() => setShowNames((s) => !s)}
          aria-expanded={showNames}
          disabled={h.count === 0}
          className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-1.5 text-left"
        >
          <span className="flex items-center gap-2">
            <span className="font-display text-2xl leading-none font-bold text-cream tabular-nums">{label}</span>
            <span className="ml-auto flex items-center gap-2">
              {h.voters.length > 0 && (
                <span className="flex -space-x-2">
                  {h.voters.slice(-3).map((v) => (
                    <Avatar key={v.id} v={v} />
                  ))}
                </span>
              )}
              <span className={`font-display text-lg font-bold tabular-nums ${reached ? "text-ok" : "text-zinc-100"}`}>
                {h.count}
                <span className="text-sm text-zinc-400">/{min}</span>
                <span className="sr-only"> marcaram. </span>
              </span>
            </span>
          </span>
          <span aria-hidden className="block h-2 -skew-x-[24deg] overflow-hidden bg-zinc-700">
            <span
              className={`block h-full origin-left transition-transform duration-300 ease-saida motion-reduce:transition-none ${
                reached ? "bg-ok" : "bg-amber-500"
              }`}
              style={{ transform: `scaleX(${pct / 100})` }}
            />
          </span>
          <span className="flex gap-2 text-meta">
            {closed ? (
              <span className="text-zinc-400">Fechado</span>
            ) : (
              <span className={reached ? "font-semibold text-ok" : "text-zinc-300"}>{interestText(h.count)}</span>
            )}
            {closed && h.count > 0 && !showNames && <span className="text-zinc-300 underline">ver registro</span>}
          </span>
        </button>
      </div>

      {showNames && h.count > 0 && closed && (
        <div className="mt-2 pl-14">
          <p className="text-meta text-zinc-400">Registro dos votos · fechou às {label}</p>
          <ol className="mt-1 flex flex-col text-sm">
            {h.voters.map((v, i) => (
              <li key={v.id} className="flex items-baseline gap-2 border-b border-zinc-700 py-1.5 last:border-0">
                <span className="w-5 shrink-0 text-right text-meta text-zinc-400 tabular-nums">{i + 1}.</span>
                <span className={`min-w-0 flex-1 truncate ${v.id === me ? "font-bold text-amber-300" : "text-zinc-300"}`}>
                  {v.nickname}
                </span>
                <span className="shrink-0 text-meta text-zinc-400 tabular-nums">{v.votedAt}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {showNames && h.count > 0 && !closed && (
        <p className="mt-2 pl-14 text-sm text-zinc-300">
          {h.voters.map((v, i) => (
            <span key={v.id} className={v.id === me ? "font-bold text-amber-300" : undefined}>
              {i > 0 && ", "}
              {v.nickname}
            </span>
          ))}
        </p>
      )}

      {h.lobby && (
        <Link
          href={`/lobbies/${h.lobby.id}`}
          className="mt-3 ml-14 flex min-h-11 items-center justify-between gap-3 rounded-controle border border-linha-campo bg-zinc-900 px-3 py-2 text-sm text-zinc-100 hover:border-amber-500"
        >
          <span className="min-w-0">
            <LobbyState lobby={h.lobby} />
            {place && <span className="block text-meta text-zinc-300">{place}</span>}
          </span>
          <span className="flex shrink-0 items-center gap-1 font-medium text-amber-300">
            {lobbyCta(h.lobby)}
            <Icon name="seta" className="size-4" />
          </span>
        </Link>
      )}
    </li>
  );
}

/**
 * Agenda do dia: resumo pessoal, ações em lote, painel do organizador e a lista
 * de horários estilo enquete (toque no quadrado para marcar/desmarcar). Tudo lê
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
      <ul className="flex flex-col gap-2">
        {optimistic.map((h) => (
          <HourRow
            key={h.hour}
            h={h}
            me={meId}
            min={min}
            pending={busy === "all" || busy === h.hour}
            onToggle={() => run(h.hour, { hours: [h.hour], marked: !h.iVoted }, () => toggleAgendaVote(day, h.hour))}
          />
        ))}
      </ul>
    </div>
  );
}
