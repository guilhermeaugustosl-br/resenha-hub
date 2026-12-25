import Link from "next/link";
import { Icon } from "@/components/icons";
import { SlotsBar } from "@/components/lobby-card";
import { Badge, buttonClass, Panel } from "@/components/ui";
import { AGENDA, hourLabel, organizerBoard, slotLocalValue } from "@/lib/agenda";
import type { AgendaHour, AgendaLobby } from "@/lib/agenda-db";
import { LOBBY_LABEL } from "./lobby-state";

export const openLobbyHref = (day: string, hour: number) => `/lobbies/novo?horario=${slotLocalValue({ day, hour })}`;

function Tile({ label, value, hot }: { label: string; value: number; hot?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-col-reverse items-center justify-end gap-1 rounded-controle px-1 py-2.5 text-center ${hot ? "bg-amber-500/15" : "bg-zinc-950/60"}`}>
      <dt className={`text-meta leading-tight ${hot ? "text-amber-300" : "text-zinc-300"}`}>{label}</dt>
      <dd className={`font-display text-2xl leading-none font-bold tabular-nums ${hot ? "text-amber-300" : value ? "text-cream" : "text-zinc-400"}`}>{value}</dd>
    </div>
  );
}

/** Estado do lobby em um selo: com vaga, cheio ou já andando. */
function LobbyBadge({ l }: { l: AgendaLobby }) {
  const free = l.maxPlayers - l.players;
  if (l.status === "open" && free > 0)
    return (
      <Badge tone="ok" dot>
        {free === 1 ? "1 vaga" : `${free} vagas`}
      </Badge>
    );
  if (l.status === "open" || l.status === "full") return <Badge>Lobby cheio</Badge>;
  return (
    <Badge tone="ouro" dot>
      {LOBBY_LABEL[l.status] ?? "Lobby"}
    </Badge>
  );
}

const HOUR = "w-10 shrink-0 font-display text-2xl leading-none font-bold text-cream tabular-nums";
const people = (n: number) => `${n} ${n === 1 ? "interessado" : "interessados"}`;

/** Só para organizador e admin: o que falta fazer no dia e como está cada lobby. */
export function OrganizerPanel({ day, hours }: { day: string; hours: AgendaHour[] }) {
  const b = organizerBoard(hours);
  return (
    <Panel aria-labelledby="painel-organizador" className="flex flex-col gap-4">
      <h2 id="painel-organizador" className="text-xl leading-tight font-bold">
        Central de organização
      </h2>

      <dl className="grid grid-cols-4 gap-1.5">
        <Tile label="Para abrir" value={b.toOpen.length} hot={b.toOpen.length > 0} />
        <Tile label="Com vaga" value={b.withRoom} />
        <Tile label="Cheios" value={b.full} />
        <Tile label="Na fila" value={b.waiting} />
      </dl>

      {b.toOpen.length > 0 && (
        <ul aria-label="Lobbies para abrir" className="flex flex-col gap-2">
          {b.toOpen.map((h) => (
            <li key={h.hour} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-controle border border-amber-500 bg-amber-500/10 p-3">
              <span className={HOUR}>{hourLabel(h.hour)}</span>
              <span className="min-w-0 flex-1 text-sm text-zinc-300">
                <span className="block font-semibold text-zinc-100">{people(h.count)}</span>
                Mínimo atingido, sem lobby
              </span>
              <Link href={openLobbyHref(day, h.hour)} className={`${buttonClass()} max-sm:w-full`}>
                Abrir lobby das {hourLabel(h.hour)}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {b.lobbies.length > 0 && (
        <ul aria-label="Lobbies do dia" className="flex flex-col divide-y divide-zinc-700">
          {b.lobbies.map((h) => {
            const l = h.lobby!;
            return (
              <li key={h.hour}>
                <Link href={`/lobbies/${l.id}`} className="group/linha flex min-h-14 items-center gap-3 py-2.5">
                  <span className={HOUR}>{hourLabel(h.hour)}</span>{" "}
                  <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-300">
                      <LobbyBadge l={l} />{" "}
                      <span>
                        {l.players}/{l.maxPlayers} no lobby
                        {l.waiting > 0 && ` · ${l.waiting} na fila`}
                      </span>
                    </span>
                    <SlotsBar filled={l.players} max={l.maxPlayers} />
                    <span className="text-meta text-zinc-400">{people(h.count)} na Agenda</span>
                  </span>
                  <span className="sr-only">Ver lobby</span>
                  <Icon name="seta" className="size-5 text-zinc-400 group-hover/linha:text-amber-300" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {b.almost.length > 0 && (
        <p className="text-sm text-zinc-300">
          <span className="font-semibold text-zinc-100">Quase lá: </span>
          {b.almost.map((h, i) => (
            <span key={h.hour} className="whitespace-nowrap">
              {i > 0 && ", "}
              {hourLabel(h.hour)} ({h.count}/{AGENDA.minPlayers})
            </span>
          ))}
        </p>
      )}

      {!b.toOpen.length && !b.lobbies.length && !b.almost.length && (
        <p className="text-sm text-zinc-300">Nenhum horário chegou perto do mínimo ainda.</p>
      )}
    </Panel>
  );
}
