import Link from "next/link";
import { PracticeBadge } from "@/components/practice-badge";
import { PlayerAvatar } from "@/components/player-avatar";
import { formatLabel, timeBR, weekdayBR } from "@/lib/format";
import { statusLabel } from "@/lib/lobby";
import type { ActiveLobby } from "@/lib/lobby-list-db";

/** Cor do selo de status: verde = dá para entrar, dourado = rolando. */
const STATUS_TONE: Record<string, string> = {
  open: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
  full: "bg-zinc-800 text-zinc-300 ring-zinc-700",
  balancing: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  veto: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  live: "bg-red-500/15 text-red-300 ring-red-500/30",
};

export function StatusPill({ status }: { status: ActiveLobby["status"] }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 font-display text-xs font-semibold uppercase tracking-wider ring-1 ring-inset ${STATUS_TONE[status] ?? "bg-zinc-800 text-zinc-400 ring-zinc-700"}`}
    >
      {status === "live" && <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-red-400" />}
      {statusLabel[status]}
    </span>
  );
}

/** Barra de vagas: um tracinho por vaga, dourado = ocupada. */
export function SlotsBar({ filled, max }: { filled: number; max: number }) {
  return (
    <span aria-hidden className="flex gap-1">
      {Array.from({ length: max }, (_, i) => (
        <span
          key={i}
          className={`h-2.5 flex-1 -skew-x-12 ${i < filled ? "bg-amber-500" : "bg-zinc-800"}`}
        />
      ))}
    </span>
  );
}

/** Canhoto do ingresso: dourado = dá para entrar, vermelho = rolando agora. */
const STUB_TONE: Record<string, string> = {
  open: "bg-amber-500 text-zinc-950",
  live: "bg-red-600 text-white",
};

/** Lobby em formato de ingresso: canhoto com a hora e, no corpo, os rostos de quem já entrou. */
export function LobbyCard({ r }: { r: ActiveLobby }) {
  return (
    <Link
      href={`/lobbies/${r.id}`}
      className={`group lift flex h-full flex-col border bg-[#14100c] ${r.iAmIn ? "border-amber-500/60" : "border-zinc-800"} hover:border-amber-500`}
    >
      <div className="flex flex-1">
        <div
          className={`flex w-28 shrink-0 flex-col justify-center gap-1 border-r-2 border-dashed border-zinc-950 px-3 py-4 sm:w-36 sm:px-4 ${STUB_TONE[r.status] ?? "bg-zinc-800 text-cream"}`}
        >
          <span className="font-display text-sm leading-none font-bold uppercase">
            {r.scheduledAt ? weekdayBR.format(r.scheduledAt).replace(".", "") : "sem horário"}
          </span>
          <span className="numeral text-[2.65rem] sm:text-6xl">{r.scheduledAt ? timeBR.format(r.scheduledAt) : "Já"}</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={r.status} />
            <span className="font-display text-sm font-bold text-zinc-300">{formatLabel[r.format]}</span>
            {r.practice && <PracticeBadge />}
          </div>
          <div className="flex items-end justify-between gap-3">
            <span className="min-w-0 text-sm text-zinc-400">
              <span className="block truncate">por {r.organizer ?? "—"}</span>
              {r.waiting > 0 && <span className="block">+{r.waiting} na fila</span>}
            </span>
            <span className="numeral shrink-0 text-4xl text-cream">
              {r.confirmed}
              <span className="text-xl text-zinc-500">/{r.maxPlayers}</span>
            </span>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3 border-t border-zinc-800 px-3 py-3 sm:px-4">
        <Faces faces={r.faces} max={r.maxPlayers} />
        <span className="ml-auto shrink-0 font-display text-base font-bold uppercase text-amber-400 transition-transform group-hover:translate-x-0.5">
          {r.iAmIn ? "Você está dentro" : r.status === "open" ? "Entrar →" : "Ver →"}
        </span>
      </div>
    </Link>
  );
}

/** Duas fileiras de cinco: a escalação do 5x5 se formando. */
function Faces({ faces, max }: { faces: ActiveLobby["faces"]; max: number }) {
  return (
    <span aria-hidden className="grid grid-cols-5 gap-1 sm:grid-cols-10">
      {Array.from({ length: max }, (_, i) => {
        const p = faces.at(i);
        return p ? (
          <PlayerAvatar key={i} nickname={p.nickname} url={p.avatarUrl} className="size-7 rounded-sm! bg-zinc-700 text-sm text-cream" />
        ) : (
          <span key={i} className="size-7 rounded-sm border border-dashed border-zinc-700" />
        );
      })}
    </span>
  );
}
