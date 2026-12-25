"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { toggleAgendaVote } from "@/app/actions/agenda";
import { Icon } from "@/components/icons";
import { Alert, Badge, ButtonLink } from "@/components/ui";
import { slotLocalValue } from "@/lib/agenda";
import type { AgendaHour, AgendaVoter } from "@/lib/agenda-db";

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
            {reached && !h.lobby && (
              <Badge tone="ok">Bateu {min}!</Badge>
            )}
            {closed && !h.lobby && <span className="text-meta text-zinc-400">fechado</span>}
            {closed && h.count > 0 && !showNames && <span className="text-meta text-zinc-300 underline">ver registro</span>}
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

      {h.lobby ? (
        <Link
          href={`/lobbies/${h.lobby.id}`}
          className="mt-3 ml-14 flex min-h-11 items-center justify-between gap-2 rounded-controle border border-linha-campo bg-zinc-900 px-3 py-2 text-sm text-zinc-100 hover:border-amber-500"
        >
          <span>
            <strong>{LOBBY_STATUS[h.lobby.status] ?? "Lobby"}</strong> · {h.lobby.players}/{h.lobby.maxPlayers}
          </span>
          <span className="flex items-center gap-1 font-medium text-amber-300">
            {h.lobby.status === "open" ? "Entrar" : "Ver"}
            <Icon name="seta" className="size-4" />
          </span>
        </Link>
      ) : (
        reached &&
        canOpenLobby &&
        !closed && (
          <ButtonLink href={`/lobbies/novo?horario=${slotLocalValue({ day, hour: h.hour })}`} className="mt-3 ml-14">
            Abrir lobby das {label}
          </ButtonLink>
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
        <Alert kind="error">{error}</Alert>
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
