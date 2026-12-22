import Link from "next/link";
import { extendCheckin } from "@/app/actions/discipline";
import { CheckinAll } from "./checkin-all";
import { CheckinButton } from "./checkin-button";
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
  serverNow,
  pausedBy = null,
  rematch = false,
}: {
  lobbyId: string;
  meId: string;
  players: CheckinPlayer[];
  canManage: boolean;
  /** Preenchido quando o check-in ainda não abriu (lobby com horário). */
  opensAt: Date | null;
  windowMinutes: number;
  /** Hora do servidor (ms) para o contador não depender do relógio do celular. */
  serverNow: number;
  /** Lobby da partida que ainda está rolando: enquanto isso o prazo não corre. */
  pausedBy?: string | null;
  /** Lobby do "Bora mais uma": quem não confirma só perde a vaga. */
  rematch?: boolean;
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
        Lobby lotado. O check-in de presença abre {dateTimeBR.format(opensAt)} (em{" "}
        <Countdown until={opensAt.toISOString()} serverNow={serverNow} warnBelow={0} />).
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-amber-700/60 bg-amber-500/5 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="section-title text-lg">
          Check-in de presença{" "}
          <span className="text-sm font-normal text-zinc-400">
            {done}/{players.length} confirmaram
          </span>
        </h2>
        {due && !pausedBy && (
          <p className="text-sm text-zinc-300">
            Prazo: <Countdown until={due.toISOString()} serverNow={serverNow} />
          </p>
        )}
      </div>

      {pausedBy && pending.length > 0 && (
        <p role="status" className="mb-3 rounded-md border border-sky-700/60 bg-sky-500/10 p-3 text-sm text-sky-200">
          Check-in pausado: <Link href={`/lobbies/${pausedBy}`} className="underline hover:text-sky-100">outra partida</Link>{" "}
          ainda está rolando. O prazo de {windowMinutes} min só começa quando ela acabar, e ninguém perde pontos
          enquanto isso. Quem já quiser pode confirmar.
        </p>
      )}
      {me && !me.checkedInAt && (
        <div className="mb-3">
          <CheckinButton lobbyId={lobbyId} />
          {!pausedBy && (
            <p className="mt-2 text-xs text-zinc-400">
              {rematch
                ? `Este lobby veio com a galera da última partida. Quem não confirmar em ${windowMinutes} min perde a vaga para o próximo da fila, sem levar falta. Não vai jogar? Toque em Sair do lobby.`
                : `Quem não confirmar em ${windowMinutes} min sai do lobby, o primeiro da fila entra no lugar e a falta tira pontos do Nível de Comprometimento.`}
            </p>
          )}
        </div>
      )}
      {me?.checkedInAt && <p className="mb-3 text-sm text-emerald-300">Presença confirmada. Aguarde os outros.</p>}
      {pending.length > 0 && (
        <p className="text-xs text-zinc-500">Falta confirmar: {pending.map((p) => p.nickname).join(", ")}.</p>
      )}
      {pending.length === 0 && (
        <p className="mb-3 text-sm text-emerald-300">Todo mundo confirmou. O organizador já pode montar os times.</p>
      )}

      {canManage && pending.length > 0 && (
        <CheckinAll lobbyId={lobbyId} pending={pending.map((p) => p.nickname)} />
      )}
      {canManage && pending.length > 0 && !pausedBy && (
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
