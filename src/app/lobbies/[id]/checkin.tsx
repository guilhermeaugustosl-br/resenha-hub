import { checkIn, checkInFor, extendCheckin } from "@/app/actions/discipline";
import { dateTimeBR } from "@/lib/format";
import { Countdown } from "./countdown";

export type CheckinPlayer = {
  playerId: string;
  nickname: string;
  checkinDueAt: Date | null;
  checkedInAt: Date | null;
};

/** Painel do check-in de presença (lobby lotado, antes de montar os times). */
export function Checkin({
  lobbyId,
  meId,
  players,
  canManage,
  opensAt,
  windowMinutes,
}: {
  lobbyId: string;
  meId: string;
  players: CheckinPlayer[];
  canManage: boolean;
  /** Preenchido quando o check-in ainda não abriu (lobby com horário). */
  opensAt: Date | null;
  windowMinutes: number;
}) {
  const done = players.filter((p) => p.checkedInAt).length;
  const pending = players.filter((p) => !p.checkedInAt);
  const me = players.find((p) => p.playerId === meId);
  const due = pending
    .map((p) => p.checkinDueAt)
    .filter((d): d is Date => !!d)
    .sort((a, b) => a.getTime() - b.getTime())[0];

  if (opensAt) {
    return (
      <section className="rounded-xl border border-zinc-700 p-4 text-sm text-zinc-300">
        Lobby lotado. O check-in de presença abre {dateTimeBR.format(opensAt)}.
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-amber-700/60 bg-amber-500/5 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          Check-in de presença{" "}
          <span className="text-sm font-normal text-zinc-400">
            {done}/{players.length} confirmaram
          </span>
        </h2>
        {due && (
          <p className="text-sm text-zinc-300">
            Prazo: <Countdown until={due.toISOString()} />
          </p>
        )}
      </div>

      {me && !me.checkedInAt && (
        <form action={checkIn} className="mb-3">
          <input type="hidden" name="id" value={lobbyId} />
          <button className="w-full rounded-md bg-emerald-500 px-4 py-3 text-lg font-bold text-zinc-950 hover:bg-emerald-400 sm:w-auto">
            Estou pronto
          </button>
          <p className="mt-2 text-xs text-zinc-400">
            Quem não confirmar em {windowMinutes} min sai do lobby, o primeiro da fila entra no lugar e a falta conta
            para punição.
          </p>
        </form>
      )}
      {me?.checkedInAt && <p className="mb-3 text-sm text-emerald-300">Presença confirmada. Aguarde os outros.</p>}
      {pending.length === 0 && (
        <p className="mb-3 text-sm text-emerald-300">Todo mundo confirmou. O organizador já pode montar os times.</p>
      )}

      <ul className="grid gap-1.5 sm:grid-cols-2">
        {players.map((p) => (
          <li key={p.playerId} className="flex items-center gap-2 text-sm">
            <span aria-hidden className={p.checkedInAt ? "text-emerald-400" : "text-zinc-500"}>
              {p.checkedInAt ? "✔" : "…"}
            </span>
            <span className={`flex-1 ${p.playerId === meId ? "font-semibold text-amber-400" : ""}`}>
              {p.nickname}
              <span className="sr-only">{p.checkedInAt ? " confirmou" : " ainda não confirmou"}</span>
            </span>
            {canManage && !p.checkedInAt && p.playerId !== meId && (
              <form action={checkInFor}>
                <input type="hidden" name="id" value={lobbyId} />
                <input type="hidden" name="playerId" value={p.playerId} />
                <button
                  className="text-xs text-zinc-500 hover:text-emerald-300"
                  aria-label={`Confirmar presença de ${p.nickname}`}
                >
                  confirmar por ele
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>

      {canManage && pending.length > 0 && (
        <form action={extendCheckin} className="mt-3 border-t border-zinc-800 pt-3">
          <input type="hidden" name="id" value={lobbyId} />
          <button className="text-sm text-zinc-400 hover:text-amber-300">
            Dar mais {windowMinutes} min para quem falta
          </button>
        </form>
      )}
    </section>
  );
}
