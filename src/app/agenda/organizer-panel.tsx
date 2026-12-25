import Link from "next/link";
import { Icon } from "@/components/icons";
import { Badge, buttonClass, Panel } from "@/components/ui";
import { hourLabel, needsLobby, organizerSlots, slotLocalValue } from "@/lib/agenda";
import type { AgendaHour } from "@/lib/agenda-db";
import { LobbyState } from "./lobby-state";

/** Só para organizador e admin: horários que bateram o mínimo e o que falta fazer em cada um. */
export function OrganizerPanel({ day, hours }: { day: string; hours: AgendaHour[] }) {
  const slots = organizerSlots(hours);
  const todo = slots.filter(needsLobby).length;
  return (
    <Panel aria-labelledby="painel-organizador" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="painel-organizador" className="text-xl leading-tight font-bold">
          Prontos para o mix
        </h2>
        {todo > 0 && <Badge tone="ouro">{todo === 1 ? "1 lobby para abrir" : `${todo} lobbies para abrir`}</Badge>}
      </div>
      {slots.length === 0 ? (
        <p className="text-sm text-zinc-300">Nenhum horário chegou ao mínimo ainda.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {slots.map((h) => {
            const label = hourLabel(h.hour);
            const todo = needsLobby(h);
            return (
              <li
                key={h.hour}
                className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-controle border p-3 ${
                  todo ? "border-amber-500 bg-amber-500/10" : "border-zinc-700"
                }`}
              >
                <span className="font-display text-2xl leading-none font-bold text-cream tabular-nums">{label}</span>
                <span className="min-w-0 flex-1 text-sm text-zinc-300">
                  <span className="block font-semibold text-zinc-100">{h.count} interessados</span>
                  {todo || !h.lobby ? "Sem lobby" : <LobbyState lobby={h.lobby} />}
                </span>
                {todo ? (
                  <Link
                    href={`/lobbies/novo?horario=${slotLocalValue({ day, hour: h.hour })}`}
                    className={`${buttonClass()} max-sm:w-full`}
                  >
                    Abrir lobby das {label}
                  </Link>
                ) : (
                  h.lobby && (
                    <Link
                      href={`/lobbies/${h.lobby.id}`}
                      aria-label={`Ver lobby das ${label}`}
                      className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-amber-300 hover:text-amber-200"
                    >
                      Ver lobby
                      <Icon name="seta" className="size-4" />
                    </Link>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
