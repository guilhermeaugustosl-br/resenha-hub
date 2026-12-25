"use client";

import Link from "next/link";
import { Icon } from "@/components/icons";
import { SlotsBar } from "@/components/lobby-card";
import { buttonClass } from "@/components/ui";
import { hourLabel, interestText, needsLobby } from "@/lib/agenda";
import type { AgendaHour, AgendaLobby, AgendaVoter } from "@/lib/agenda-db";
import { LOBBY_LABEL, lobbyCta, lobbyPlaces, myPlaceText } from "./lobby-state";

function Avatar({ v, className = "size-7" }: { v: AgendaVoter; className?: string }) {
  const cls = `${className} shrink-0 rounded-full`;
  return v.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={v.avatarUrl} alt="" className={`${cls} object-cover`} loading="lazy" />
  ) : (
    <span aria-hidden className={`${cls} flex items-center justify-center bg-zinc-700 font-display text-meta font-bold text-zinc-100 uppercase`}>
      {v.nickname.slice(0, 1)}
    </span>
  );
}

/** Uma linha só com o que mais importa agora: o lobby, se houver; senão, o que falta para o mínimo. */
function status(h: AgendaHour, reached: boolean): { text: string; tone: string } {
  if (h.lobby) return { text: LOBBY_LABEL[h.lobby.status] ?? "Lobby", tone: h.lobby.status === "open" ? "font-semibold text-amber-300" : "text-zinc-300" };
  if (!h.open) return { text: "Fechado", tone: "text-zinc-400" };
  return { text: interestText(h.count), tone: reached ? "font-semibold text-ok" : h.count ? "text-zinc-300" : "text-zinc-400" };
}

function LobbyBox({ lobby, label }: { lobby: AgendaLobby; label: string }) {
  const place = myPlaceText(lobby);
  const cta = lobbyCta(lobby);
  return (
    <section aria-label={`Lobby das ${label}`} className="flex flex-col gap-3 rounded-controle bg-zinc-950/60 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <strong className="text-zinc-100">{LOBBY_LABEL[lobby.status] ?? "Lobby"}</strong>
        <span className="text-zinc-300">{lobbyPlaces(lobby)}</span>
      </div>
      <SlotsBar filled={lobby.players} max={lobby.maxPlayers} />
      {place && <p className="text-sm text-zinc-300">{place}</p>}
      <Link href={`/lobbies/${lobby.id}`} className={buttonClass(cta === "Ver lobby" ? "secundario" : "principal")}>
        {cta}
      </Link>
    </section>
  );
}

/** Quem marcou. Depois que o horário fecha, vira o registro com a hora de cada voto. */
function Voters({ h, me, label }: { h: AgendaHour; me: string; label: string }) {
  if (!h.count) return <p className="text-sm text-zinc-300">{h.open ? "Ninguém marcou ainda. Seja a primeira pessoa." : "Ninguém marcou este horário."}</p>;
  const name = (v: AgendaVoter) => (
    <span className={`min-w-0 flex-1 truncate ${v.id === me ? "font-bold text-amber-300" : "text-zinc-100"}`}>{v.nickname}</span>
  );
  if (!h.open)
    return (
      <div>
        <p className="text-meta text-zinc-400">Registro dos votos · fechou às {label}</p>
        <ol className="mt-1 flex flex-col text-sm">
          {h.voters.map((v, i) => (
            <li key={v.id} className="flex items-center gap-2 border-b border-zinc-700 py-1.5 last:border-0">
              <span className="w-5 shrink-0 text-right text-meta text-zinc-400 tabular-nums">{i + 1}.</span>
              {name(v)}
              <span className="shrink-0 text-meta text-zinc-400 tabular-nums">{v.votedAt}</span>
            </li>
          ))}
        </ol>
      </div>
    );
  return (
    <div>
      <p className="text-meta text-zinc-400">
        {h.count} {h.count === 1 ? "interessado" : "interessados"}
      </p>
      <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-sm sm:grid-cols-3">
        {h.voters.map((v) => (
          <li key={v.id} className="flex min-w-0 items-center gap-2">
            <Avatar v={v} />
            {name(v)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Um horário da Agenda: linha compacta que abre com quem marcou e o estado do lobby. */
export function HourCard({
  h,
  me,
  min,
  pending,
  expanded,
  onExpand,
  onToggle,
}: {
  h: AgendaHour;
  me: string;
  min: number;
  pending: boolean;
  expanded: boolean;
  /** Recebe o botão tocado, para a lista não pular. */
  onExpand: (button: HTMLElement) => void;
  onToggle: () => void;
}) {
  const reached = h.count >= min;
  const label = hourLabel(h.hour);
  const { text, tone } = status(h, reached);

  return (
    <li id={label} className={`painel relative scroll-mt-24 overflow-hidden ${h.iVoted ? "border-amber-700!" : ""}`}>
      <div className="flex items-center gap-1 pl-1.5">
        <button
          type="button"
          onClick={onToggle}
          disabled={!h.open || pending}
          aria-pressed={h.iVoted}
          aria-label={h.iVoted ? `Desmarcar ${label}` : `Marcar ${label}`}
          className="group/marca aperta flex size-11 shrink-0 items-center justify-center rounded-controle disabled:cursor-not-allowed"
        >
          <span
            className={`flex size-7 items-center justify-center rounded-controle border-2 ${
              h.iVoted
                ? "border-amber-500 bg-amber-500 text-zinc-950"
                : "border-linha-campo text-transparent group-not-disabled/marca:group-hover/marca:border-amber-500"
            } ${h.open ? "" : "opacity-50"}`}
          >
            <Icon key={String(h.iVoted)} name="ok" className={`size-5 ${h.iVoted ? "chega" : ""}`} />
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => onExpand(e.currentTarget)}
          aria-expanded={expanded}
          aria-controls={`${label}-detalhes`}
          className="group/abre flex min-h-14 min-w-0 flex-1 items-center gap-3 pr-3 pl-1 text-left"
        >
          <span className={`w-10 shrink-0 font-display text-2xl leading-none font-bold tabular-nums ${h.open || h.lobby ? "text-cream" : "text-zinc-400"}`}>
            {label}
          </span>
          <span className={`min-w-0 flex-1 text-sm leading-tight ${tone}`}>
            {text}
            {h.lobby && (
              <span className="mt-0.5 block text-meta font-normal text-zinc-300 tabular-nums">
                {" "}
                {h.lobby.players}/{h.lobby.maxPlayers} no lobby
              </span>
            )}
          </span>
          {h.voters.length > 0 && (
            <span aria-hidden className="flex -space-x-2 max-sm:hidden">
              {h.voters.slice(-4).map((v) => (
                <Avatar key={v.id} v={v} className="size-7 ring-2 ring-zinc-900" />
              ))}
            </span>
          )}
          <span className={`text-right font-display text-lg leading-none font-bold tabular-nums ${reached ? "text-ok" : h.count ? "text-zinc-100" : "text-zinc-400"}`}>
            {h.count}
            {/* Com lobby, "3/10" ao lado de "Lobby aberto" pareceria gente dentro dele. */}
            {h.lobby ? (
              <span className="mt-0.5 block font-sans text-meta leading-tight font-normal text-zinc-400"> marcaram</span>
            ) : (
              <>
                <span className="text-sm text-zinc-400">/{min}</span>
                <span className="sr-only"> marcaram</span>
              </>
            )}
          </span>
          <Icon
            name="seta"
            className={`size-5 text-zinc-400 transition-transform duration-200 ease-saida group-hover/abre:text-amber-300 motion-reduce:transition-none ${
              expanded ? "-rotate-90" : "rotate-90"
            }`}
          />
        </button>
      </div>

      {expanded && (
        <div id={`${label}-detalhes`} className="rh-pop flex flex-col gap-4 px-4 pt-1 pb-5">
          {h.lobby && <LobbyBox lobby={h.lobby} label={label} />}
          {needsLobby(h) && (
            <p className="text-sm text-zinc-300">O mínimo foi atingido. Agora um organizador pode abrir o lobby.</p>
          )}
          <Voters h={h} me={me} label={label} />
        </div>
      )}

      {/* A borda de baixo é a barra de progresso até o mínimo. */}
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.75 bg-zinc-800">
        <span
          className={`block h-full origin-left transition-transform duration-300 ease-saida motion-reduce:transition-none ${
            reached ? "bg-ok" : "bg-amber-500"
          } ${h.open ? "" : "opacity-50"}`}
          style={{ transform: `scaleX(${Math.min(1, h.count / min)})` }}
        />
      </span>
    </li>
  );
}
