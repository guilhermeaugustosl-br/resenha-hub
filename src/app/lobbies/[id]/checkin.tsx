import Link from "next/link";
import { extendCheckin } from "@/app/actions/discipline";
import { CheckinAll } from "./checkin-all";
import { CheckinButton } from "./checkin-button";
import { Icon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { buttonClass } from "@/components/ui";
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
      <section className="painel p-4 text-sm text-zinc-300">
        Lobby lotado. O check-in de presença abre {dateTimeBR.format(opensAt)} (em{" "}
        <Countdown until={opensAt.toISOString()} serverNow={serverNow} warnBelow={0} />).
      </section>
    );
  }

  return (
    <section className="painel border-amber-700 p-4 sm:p-6">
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
        <p role="status" className="mb-3 rounded-controle border border-azul/60 p-3 text-sm text-azul-hi">
          Check-in pausado: <Link href={`/lobbies/${pausedBy}`} className="underline hover:text-zinc-100">outra partida</Link>{" "}
          ainda está rolando. O prazo de {windowMinutes} min só começa quando ela acabar, e ninguém perde pontos
          enquanto isso. Quem já quiser pode confirmar.
        </p>
      )}
      {me && !me.checkedInAt && (
        <div className="mb-3">
          <CheckinButton lobbyId={lobbyId} />
          {!pausedBy && (
            <p className="mt-2 text-sm text-zinc-300">
              {rematch
                ? `Este lobby veio com a galera da última partida. Quem não confirmar em ${windowMinutes} min perde a vaga para o próximo da fila, sem levar falta. Não vai jogar? Toque em Sair do lobby.`
                : `Quem não confirmar em ${windowMinutes} min sai do lobby, o primeiro da fila entra no lugar e a falta tira pontos do Nível de Comprometimento.`}
            </p>
          )}
        </div>
      )}
      {me?.checkedInAt && (
        <p className="mb-3 flex items-center gap-3 text-base font-medium text-ok">
          <span className="confirmado flex size-9 shrink-0 items-center justify-center rounded-full bg-ok/15">
            <Icon name="ok" className="size-5" />
          </span>
          Presença confirmada. Aguarde os outros.
        </p>
      )}
      {pending.length > 0 && (
        <p className="text-sm text-zinc-300">Falta confirmar: {pending.map((p) => p.nickname).join(", ")}.</p>
      )}
      {pending.length === 0 && (
        <p className="mb-3 text-sm text-ok">Todo mundo confirmou. O organizador já pode montar os times.</p>
      )}

      {canManage && pending.length > 0 && (
        <CheckinAll lobbyId={lobbyId} pending={pending.map((p) => p.nickname)} />
      )}
      {canManage && pending.length > 0 && !pausedBy && (
        <form action={extendCheckin} className="mt-3 border-t border-zinc-800 pt-3">
          <input type="hidden" name="id" value={lobbyId} />
          <SubmitButton className={buttonClass("leve")}>
            Dar mais {windowMinutes} min para quem falta
          </SubmitButton>
        </form>
      )}
    </section>
  );
}
