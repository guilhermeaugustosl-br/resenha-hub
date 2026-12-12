import Link from "next/link";
import { PracticeBadge } from "@/components/practice-badge";
import { dateTimeBR, formatLabel } from "@/lib/format";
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
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-display text-xs font-semibold uppercase tracking-wider ring-1 ring-inset ${STATUS_TONE[status] ?? "bg-zinc-800 text-zinc-400 ring-zinc-700"}`}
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
          className={`h-1.5 flex-1 rounded-full ${i < filled ? "bg-amber-500 shadow-[0_0_8px_rgb(232_159_26/0.5)]" : "bg-zinc-800"}`}
        />
      ))}
    </span>
  );
}

export function LobbyCard({ r }: { r: ActiveLobby }) {
  return (
    <Link
      href={`/lobbies/${r.id}`}
      className={`group surface flex flex-col gap-3 p-4 transition-colors hover:border-amber-500/60 ${r.iAmIn ? "border-amber-500/40" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={r.status} />
            <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-display text-xs font-bold tracking-wider text-zinc-200">
              {formatLabel[r.format]}
            </span>
            {r.practice && <PracticeBadge />}
          </div>
          <span className="font-display text-xl font-bold uppercase text-cream">
            {r.scheduledAt ? dateTimeBR.format(r.scheduledAt) : "Sem horário marcado"}
          </span>
        </div>
        <span className="shrink-0 text-right">
          <span className="block font-display text-2xl leading-none font-bold tabular-nums text-cream">
            {r.confirmed}
            <span className="text-base text-zinc-500">/{r.maxPlayers}</span>
          </span>
          {r.waiting > 0 && <span className="text-xs text-zinc-400">+{r.waiting} na fila</span>}
        </span>
      </div>
      <SlotsBar filled={r.confirmed} max={r.maxPlayers} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="text-zinc-500">por {r.organizer ?? "—"}</span>
        {r.iAmIn ? (
          <span className="ml-auto rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-400">
            você está dentro
          </span>
        ) : (
          <span className="ml-auto font-display text-sm font-bold uppercase tracking-wider text-amber-400 transition-transform group-hover:translate-x-0.5">
            {r.status === "open" ? "Entrar →" : "Ver →"}
          </span>
        )}
      </div>
    </Link>
  );
}
