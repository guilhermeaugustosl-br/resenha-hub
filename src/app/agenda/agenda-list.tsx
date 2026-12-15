"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { toggleAgendaVote } from "@/app/actions/agenda";
import { slotLocalValue } from "@/lib/agenda";
import type { AgendaHour, AgendaVoter } from "@/lib/agenda-db";

function Avatar({ v }: { v: AgendaVoter }) {
  const cls = "size-7 rounded-full ring-2 ring-zinc-900";
  return v.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={v.avatarUrl} alt="" className={`${cls} object-cover`} loading="lazy" />
  ) : (
    <span className={`${cls} flex items-center justify-center bg-zinc-700 font-display text-xs font-bold uppercase text-zinc-200`}>
      {v.nickname.slice(0, 1)}
    </span>
  );
}

const LOBBY_STATUS: Record<string, string> = {
  open: "Lobby aberto",
  full: "Lobby cheio",
  balancing: "Montando times",
  veto: "Veto de mapas",
  live: "Em jogo",
  finished: "Encerrado",
};

function HourRow({
  h,
  day,
  me,
  min,
  canOpenLobby,
  pending,
  onToggle,
}: {
  h: AgendaHour;
  day: string;
  me: string;
  min: number;
  canOpenLobby: boolean;
  pending: boolean;
  onToggle: () => void;
}) {
  const [showNames, setShowNames] = useState(false);
  const reached = h.count >= min;
  const pct = Math.min(100, (h.count / min) * 100);
  const closed = !h.open;
  const label = `${h.hour}h`;

  return (
    <li className={`surface p-3 transition-colors ${h.iVoted ? "border-amber-500/50" : ""}`}>
      <div className={`flex items-center gap-3 ${closed ? "opacity-60" : ""}`}>
        <button
          type="button"
          onClick={onToggle}
          disabled={closed || pending}
          aria-pressed={h.iVoted}
          aria-label={h.iVoted ? `Desmarcar ${label}` : `Marcar ${label}`}
          className={`flex size-11 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
            h.iVoted
              ? "border-amber-500 bg-amber-500 text-zinc-950"
              : "border-zinc-600 text-transparent hover:border-amber-500 active:bg-amber-500/20"
          } disabled:cursor-not-allowed`}
        >
          <svg viewBox="0 0 24 24" aria-hidden className="size-6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
        </button>

        <button
          type="button"
          onClick={() => setShowNames((s) => !s)}
          aria-expanded={showNames}
          disabled={h.count === 0}
          className="flex min-w-0 flex-1 flex-col gap-1.5 text-left"
        >
          <span className="flex items-center gap-2">
            <span className="font-display text-2xl leading-none font-bold text-cream tabular-nums">{label}</span>
            {reached && !h.lobby && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-display text-xs font-bold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-500/30 ring-inset">
                Bateu {min}!
              </span>
            )}
            {closed && !h.lobby && <span className="text-xs text-zinc-500">fechado</span>}
            {closed && h.count > 0 && !showNames && <span className="text-xs text-zinc-500 underline">ver registro</span>}
            <span className="ml-auto flex items-center gap-2">
              {h.voters.length > 0 && (
                <span className="flex -space-x-2">
                  {h.voters.slice(-3).map((v) => (
                    <Avatar key={v.id} v={v} />
                  ))}
                </span>
              )}
              <span className={`font-display text-lg font-bold tabular-nums ${reached ? "text-emerald-300" : "text-zinc-300"}`}>
                {h.count}
                <span className="text-sm text-zinc-500">/{min}</span>
              </span>
            </span>
          </span>
          <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-zinc-800">
            <span
              className={`block h-full rounded-full transition-[width] duration-300 ${
                reached ? "bg-emerald-500 shadow-[0_0_10px_rgb(16_185_129/0.5)]" : "bg-amber-500"
              }`}
              style={{ width: `${pct}%` }}
            />
          </span>
        </button>
      </div>

      {showNames && h.count > 0 && closed && (
        <div className="mt-2 pl-14">
          <p className="eyebrow text-zinc-500">Registro dos votos · fechou às {label}</p>
          <ol className="mt-1 flex flex-col text-sm">
            {h.voters.map((v, i) => (
              <li key={v.id} className="flex items-baseline gap-2 border-b border-zinc-800/70 py-1 last:border-0">
                <span className="w-5 shrink-0 text-right text-xs text-zinc-600 tabular-nums">{i + 1}.</span>
                <span className={`min-w-0 flex-1 truncate ${v.id === me ? "font-bold text-amber-300" : "text-zinc-300"}`}>
                  {v.nickname}
                </span>
                <span className="shrink-0 text-xs text-zinc-400 tabular-nums">{v.votedAt}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {showNames && h.count > 0 && !closed && (
        <p className="mt-2 pl-14 text-sm text-zinc-400">
          {h.voters.map((v, i) => (
            <span key={v.id} className={v.id === me ? "font-bold text-amber-300" : undefined}>
              {i > 0 && ", "}
              {v.nickname}
            </span>
          ))}
        </p>
      )}

      {h.lobby ? (
        <Link
          href={`/lobbies/${h.lobby.id}`}
          className="mt-3 ml-14 flex min-h-11 items-center justify-between gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200 hover:bg-emerald-500/20"
        >
          <span>
            <strong>{LOBBY_STATUS[h.lobby.status] ?? "Lobby"}</strong> · {h.lobby.players}/{h.lobby.maxPlayers}
          </span>
          <span className="font-display font-bold uppercase tracking-wider">
            {h.lobby.status === "open" ? "Entrar →" : "Ver →"}
          </span>
        </Link>
      ) : (
        reached &&
        canOpenLobby &&
        !closed && (
          <Link
            href={`/lobbies/novo?horario=${slotLocalValue({ day, hour: h.hour })}`}
            className="btn btn-glow mt-3 ml-14 flex min-h-11 items-center justify-center rounded-md bg-amber-500 px-4 py-2 text-zinc-950 hover:bg-amber-400"
          >
            Abrir lobby das {label}
          </Link>
        )
      )}
    </li>
  );
}

/** Lista de horários estilo enquete: toque no círculo para marcar/desmarcar. */
export function AgendaList({
  day,
  hours,
  meId,
  canOpenLobby,
  min,
}: {
  day: string;
  hours: AgendaHour[];
  meId: string;
  canOpenLobby: boolean;
  min: number;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pendingHour, setPendingHour] = useState<number | null>(null);
  const [, startTransition] = useTransition();
  const [optimistic, toggle] = useOptimistic(hours, (state, hour: number) =>
    state.map((h) => {
      if (h.hour !== hour) return h;
      const iVoted = !h.iVoted;
      const voters = iVoted
        ? [...h.voters, { id: meId, nickname: "Você", avatarUrl: null }]
        : h.voters.filter((v) => v.id !== meId);
      return { ...h, iVoted, voters, count: voters.length };
    }),
  );

  const onToggle = (hour: number) => {
    setError(null);
    setPendingHour(hour);
    startTransition(async () => {
      toggle(hour);
      const r = await toggleAgendaVote(day, hour);
      if (r.error) setError(r.error);
      setPendingHour(null);
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p role="alert" className="rounded-md border border-red-800 bg-red-950/50 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {optimistic.map((h) => (
          <HourRow
            key={h.hour}
            h={h}
            day={day}
            me={meId}
            min={min}
            canOpenLobby={canOpenLobby}
            pending={pendingHour === h.hour}
            onToggle={() => onToggle(h.hour)}
          />
        ))}
      </ul>
    </div>
  );
}
