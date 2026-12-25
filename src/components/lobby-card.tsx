import Link from "next/link";
import type { ComponentProps } from "react";
import { PlayerAvatar } from "@/components/player-avatar";
import { Badge, buttonClass } from "@/components/ui";
import { dateTimeBR, formatLabel } from "@/lib/format";
import { statusLabel } from "@/lib/lobby";
import type { ActiveLobby } from "@/lib/lobby-list-db";

/** Verde = dá para entrar; dourado = o mix está andando. */
const STATUS_TONE: Partial<Record<ActiveLobby["status"], ComponentProps<typeof Badge>["tone"]>> = {
  open: "ok",
  balancing: "ouro",
  veto: "ouro",
  live: "ouro",
};

export function StatusPill({ status }: { status: ActiveLobby["status"] }) {
  const tone = STATUS_TONE[status];
  return (
    <Badge tone={tone} dot={!!tone}>
      {statusLabel[status]}
    </Badge>
  );
}

/** Selo de treino, para ficar ao lado do formato. */
export function PracticeTag() {
  return (
    <span title="Treino: não conta para RP, ranking, temporada, conquistas nem comprometimento">
      <Badge tone="azul">Treino</Badge>
    </span>
  );
}

/** Barra de vagas com o corte inclinado da marca: um pedaço por vaga, dourado = ocupada. */
export function SlotsBar({ filled, max }: { filled: number; max: number }) {
  return (
    <span aria-hidden className="flex gap-1 px-0.5">
      {Array.from({ length: max }, (_, i) => (
        <span
          key={i}
          className={`h-2.5 flex-1 -skew-x-20 rounded-[1px] ${i < filled ? "enche bg-linear-to-b from-amber-300 to-amber-500" : "bg-zinc-700"}`}
        />
      ))}
    </span>
  );
}

/** Foto de mapa sumindo para a esquerda, para o cartão de destaque de um lobby. É só enfeite. */
export function MapPhoto() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-y-0 right-0 w-full bg-[url(/maps/mirage.webp)] mask-l-from-20% mask-l-to-95% mask-b-from-35% bg-cover bg-center opacity-35 sm:w-3/5 sm:opacity-55"
    />
  );
}

const when = (r: ActiveLobby) => (r.scheduledAt ? dateTimeBR.format(r.scheduledAt) : "Sem horário marcado");
const action = (r: ActiveLobby) => (r.iAmIn ? "Abrir lobby" : r.status === "open" ? "Entrar" : "Ver lobby");
const by = (r: ActiveLobby) => `por ${r.organizer ?? "—"}`;

function Tags({ r }: { r: ActiveLobby }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2">
      <StatusPill status={r.status} />
      <Badge>{formatLabel[r.format]}</Badge>
      {r.practice && <PracticeTag />}
      {r.iAmIn && <Badge tone="ouro">Você está dentro</Badge>}
    </span>
  );
}

/** "7 de 10 jogadores, 2 na fila". */
const crowd = (r: ActiveLobby) =>
  `${r.confirmed} de ${r.maxPlayers} jogadores${r.waiting > 0 ? `, ${r.waiting} na fila` : ""}`;

/* O cartão inteiro é o link; o "botão" dentro dele é só a aparência. */

/** Lobby em um cartão comum, para listas. */
export function LobbyCard({ r }: { r: ActiveLobby }) {
  return (
    <Link href={`/lobbies/${r.id}`} className="group painel lift flex h-full flex-col gap-4 p-4 hover:border-amber-500">
      <span className="flex items-start justify-between gap-3">
        <Tags r={r} />
        <span className="shrink-0 text-right">
          <span className="block font-display text-lg leading-6 font-bold tabular-nums text-cream">
            {r.confirmed}/{r.maxPlayers}
          </span>
          {r.waiting > 0 && <span className="block text-meta text-zinc-300">+{r.waiting} na fila</span>}
        </span>
      </span>
      <span className="font-display text-xl leading-tight font-bold uppercase text-cream">{when(r)}</span>
      <SlotsBar filled={r.confirmed} max={r.maxPlayers} />
      <span className="mt-auto flex items-center justify-between gap-3">
        <span className="min-w-0 truncate text-sm text-zinc-300">{by(r)}</span>
        <span className={`${buttonClass("secundario")} shrink-0 group-hover:border-amber-500 group-hover:text-amber-300`}>
          {action(r)}
        </span>
      </span>
    </Link>
  );
}

/** Lobby ao lado do "Fala" no início: o meu, ou o próximo. */
export function LobbyAside({ r }: { r: ActiveLobby }) {
  return (
    <Link href={`/lobbies/${r.id}`} className="group painel lift flex h-full flex-col justify-between gap-5 p-4 hover:border-amber-500 sm:p-6">
      <Tags r={r} />
      <span>
        <span className="block font-display text-[1.75rem] leading-tight font-bold uppercase text-cream sm:text-titulo">{when(r)}</span>
        <span className="mt-1 block text-sm text-zinc-300">
          {by(r)}, {crowd(r)}
        </span>
      </span>
      <SlotsBar filled={r.confirmed} max={r.maxPlayers} />
      <span className={buttonClass("principal")}>{action(r)}</span>
    </Link>
  );
}

/** Lobby de destaque no topo da lista, com a foto do mapa e quem já está dentro. */
export function LobbyFeature({ r }: { r: ActiveLobby }) {
  return (
    <Link href={`/lobbies/${r.id}`} className="group painel-destaque lift block overflow-hidden p-4 hover:border-amber-500 sm:p-6">
      <MapPhoto />
      <span className="relative flex flex-col gap-5">
        <span className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <span className="min-w-0">
            <Tags r={r} />
            <span className="mt-3 block font-display text-titulo font-bold uppercase text-cream sm:text-heroi">{when(r)}</span>
            <span className="mt-1 block text-sm text-zinc-300">
              {by(r)}, {crowd(r)}
            </span>
          </span>
          <span className={`${buttonClass("principal", "lg")} shrink-0`}>{action(r)}</span>
        </span>
        <SlotsBar filled={r.confirmed} max={r.maxPlayers} />
        <span aria-hidden className="flex pl-2">
          {Array.from({ length: r.maxPlayers }, (_, i) => {
            const f = r.faces.at(i);
            return f ? (
              <PlayerAvatar
                key={i}
                nickname={f.nickname}
                url={f.avatarUrl}
                className="-ml-2 size-8 bg-superficie-alta text-sm text-cream ring-1 ring-linha-campo"
              />
            ) : (
              <span key={i} className="-ml-2 size-8 shrink-0 rounded-full border border-dashed border-linha-campo bg-zinc-950/60" />
            );
          })}
        </span>
      </span>
    </Link>
  );
}

/** Separa o lobby de destaque (o meu, ou o primeiro) dos outros. */
export function splitLobbies(rows: ActiveLobby[]) {
  const main = rows.find((r) => r.iAmIn) ?? rows.at(0) ?? null;
  return { main, others: rows.filter((r) => r !== main) };
}
