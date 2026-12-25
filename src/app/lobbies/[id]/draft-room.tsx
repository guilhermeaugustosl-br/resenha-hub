"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { confirmTeams, draftPick, resetParity, submitParity, undoTeams } from "@/app/actions/lobbies";
import type { FormState } from "@/app/actions/types";
import { Icon } from "@/components/icons";
import { PlayerHoverCard } from "@/components/player-hover-card";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Button, buttonClass } from "@/components/ui";
import { CS_ROLES, roleLabel, type CsRole } from "@/lib/cs-roles";
import { DRAFT_NUMBERS } from "@/lib/draft";
import type { BalanceLevel, DraftRoomPlayer, DraftRoomTeam, DraftRoomView } from "@/lib/draft-room";
import type { PlayerCardData } from "@/lib/player-card";
import { faixaRating } from "@/lib/rating-faixas";
import { MIN_MATCHES_FOR_AVERAGES } from "@/lib/stats";
import { DraftMotion, tilt } from "./draft-motion";

type Team = "A" | "B";
type Cards = Record<string, PlayerCardData>;

const other = (t: Team): Team => (t === "A" ? "B" : "A");
const dec = (v: number, casas: number) => v.toFixed(casas).replace(".", ",");
const roleNames = (roles: CsRole[]) => new Intl.ListFormat("pt-BR").format(roles.map((r) => roleLabel(r)!));
const LEVEL: Record<BalanceLevel, string> = {
  balanced: "Equilibrado",
  slight: "Leve vantagem",
  uneven: "Desequilibrado",
};

/**
 * Cores: dourado é o meu time e o adversário fica em creme neutro. Quem não está
 * em nenhum dos dois (assistindo ou ainda disponível) vê os dois neutros.
 */
type Tone = "meu" | "neutro" | "apagado";
const TONE: Record<Tone, { text: string; box: string; turn: string; slot: string; bar: string; chip: string; photo: string; light: string }> = {
  meu: {
    text: "text-amber-300",
    box: "border-amber-700 bg-linear-to-b from-amber-500/20 to-amber-500/5",
    turn: "border-amber-400 ring-1 ring-amber-400",
    slot: "bg-linear-to-r from-amber-500/20 to-zinc-950/70 to-60%",
    bar: "bg-linear-to-b from-amber-300 to-amber-600",
    chip: "bg-amber-500 text-zinc-950",
    photo: "bg-amber-900",
    light: "from-amber-500/30",
  },
  neutro: {
    text: "text-zinc-200",
    box: "border-zinc-600 bg-linear-to-b from-zinc-200/12 to-zinc-200/4",
    turn: "border-zinc-200 ring-1 ring-zinc-200",
    slot: "bg-linear-to-r from-zinc-200/14 to-zinc-950/70 to-60%",
    bar: "bg-linear-to-b from-zinc-100 to-zinc-400",
    chip: "bg-zinc-300 text-zinc-950",
    photo: "bg-zinc-700",
    light: "from-zinc-200/20",
  },
  // Segundo time de quem só assiste: o mesmo creme, mais escuro.
  apagado: {
    text: "text-zinc-300",
    box: "border-zinc-700 bg-linear-to-b from-zinc-200/8 to-zinc-200/2",
    turn: "border-zinc-200 ring-1 ring-zinc-200",
    slot: "bg-linear-to-r from-zinc-200/8 to-zinc-950/70 to-60%",
    bar: "bg-linear-to-b from-zinc-400 to-zinc-600",
    chip: "bg-zinc-500 text-zinc-950",
    photo: "bg-zinc-800",
    light: "from-zinc-200/20",
  },
};

/**
 * Draft Room: par ou ímpar, escolhas e times fechados, até o organizador
 * confirmar. Todo mundo acompanha em tempo real (LiveRefresh). Quem decide a
 * vez e se a escolha vale é sempre o servidor; aqui só se mostra o estado de
 * `draftRoomView` e se chamam as ações do draft.
 */
export function DraftRoom({
  lobbyId,
  matchId,
  meId,
  room,
  cards,
  vetoStarts,
}: {
  lobbyId: string;
  matchId: string;
  meId: string;
  room: DraftRoomView;
  /** Card de stats de cada jogador (já carregado pela página). */
  cards: Cards;
  vetoStarts: Team | null;
}) {
  const mine = room.viewer.team;
  // Meu time sempre à esquerda; para quem assiste, o time A.
  const left: Team = mine ?? "A";
  const sides = [left, other(left)] as const;
  const toneOf = (t: Team): Tone => (t === mine ? "meu" : mine || t === left ? "neutro" : "apagado");
  const nameOf = (t: Team) => room.players[room.teams[t].captainId]?.nickname ?? t;

  const last = room.picks.at(-1);
  const turnText =
    room.phase === "done"
      ? "Times fechados."
      : room.phase === "parity"
        ? "Par ou ímpar."
        : room.viewer.canPick
          ? "Sua vez de escolher."
          : `Vez do time ${room.turn ? nameOf(room.turn) : ""}.`;

  return (
    <DraftMotion
      picks={room.picks}
      phase={room.phase}
      aria-labelledby="draft-room"
      // As margens de rolagem deixam o foco do teclado longe do menu do topo e das barras de baixo.
      className="relative isolate -mx-4 border-y border-zinc-700 px-3 py-5 sm:mx-0 sm:rounded-palco sm:border sm:px-6 sm:py-6 lg:mx-[calc(50%-min(50vw-1rem,40rem))] [&_:is(button,summary)]:scroll-mt-32 [&_:is(button,summary)]:scroll-mb-44"
    >
      <span aria-hidden className="absolute inset-0 -z-10 overflow-hidden bg-zinc-950 sm:rounded-[inherit]">
        <span className="absolute inset-x-0 top-0 h-80 bg-[url(/maps/mirage.webp)] mask-b-from-20% bg-cover bg-center opacity-20" />
        {/* Luz do lado de quem está na vez; com os times fechados, dos dois. */}
        {sides.map((t, i) => (
          <span
            key={t}
            className={`absolute top-0 h-[36rem] w-3/4 to-transparent to-70% transition-opacity duration-500 motion-reduce:transition-none ${
              i ? "right-0 bg-radial-[at_100%_25%]" : "left-0 bg-radial-[at_0%_25%]"
            } ${TONE[toneOf(t)].light} ${room.turn === t || room.phase === "done" ? "" : "opacity-0"}`}
          />
        ))}
      </span>
      {/* O leitor de tela ouve só a última escolha e de quem é a vez, não a tela inteira. */}
      <p role="status" className="sr-only">
        {last && `Time ${nameOf(last.team)} escolheu ${room.players[last.playerId]?.nickname}. `}
        {turnText}
      </p>

      <Header room={room} sides={sides} toneOf={toneOf} nameOf={nameOf} />

      {room.phase === "parity" && <Parity lobbyId={lobbyId} room={room} sides={sides} toneOf={toneOf} nameOf={nameOf} />}

      <div
        className={
          room.phase === "parity"
            ? "mt-6"
            : "mt-5 grid grid-cols-2 items-start gap-2.5 sm:gap-4 xl:grid-cols-[14.5rem_minmax(0,1fr)_14.5rem] xl:gap-5"
        }
      >
        {room.phase !== "parity" &&
          sides.map((t, i) => (
            <TeamPanel
              key={t}
              team={room.teams[t]}
              room={room}
              cards={cards}
              meId={meId}
              name={nameOf(t)}
              tone={toneOf(t)}
              onTurn={room.turn === t}
              className={i ? "xl:order-3" : ""}
            />
          ))}
        <div className="col-span-2 min-w-0 xl:order-2 xl:col-span-1">
          {room.phase === "done" ? (
            <Closed lobbyId={lobbyId} room={room} sides={sides} toneOf={toneOf} nameOf={nameOf} vetoStarts={vetoStarts} />
          ) : (
            <Pool lobbyId={lobbyId} matchId={matchId} room={room} cards={cards} nameOf={nameOf} />
          )}
        </div>
      </div>

      {room.picks.length > 0 && (
        <details className="mt-5 text-sm">
          <summary className="w-fit cursor-pointer py-3 text-zinc-300 hover:text-zinc-100">
            Histórico das escolhas
          </summary>
          <ol className="grid gap-x-6 gap-y-1 text-zinc-300 sm:grid-cols-2">
            {room.picks.map((p) => (
              <li key={p.pickNo}>
                {p.pickNo}. Time {nameOf(p.team)} escolheu {room.players[p.playerId]?.nickname ?? "?"}
              </li>
            ))}
          </ol>
        </details>
      )}

      {(room.viewer.canResetParity || (room.viewer.canUndo && room.phase !== "done")) && (
        <div className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-zinc-800 pt-3">
          {room.viewer.canResetParity && (
            <form action={resetParity}>
              <input type="hidden" name="id" value={lobbyId} />
              <SubmitButton className="min-h-11 rounded-controle px-3 text-sm text-zinc-300 hover:bg-superficie-alta hover:text-zinc-100">
                Reiniciar o par ou ímpar (fica registrado)
              </SubmitButton>
            </form>
          )}
          {room.viewer.canUndo && <Undo lobbyId={lobbyId} />}
        </div>
      )}
    </DraftMotion>
  );
}

type Sides = {
  room: DraftRoomView;
  sides: readonly [Team, Team];
  toneOf: (t: Team) => Tone;
  nameOf: (t: Team) => string;
};

/* ---------------------------------------------------------------- topo */

function Header({ room, sides, toneOf, nameOf }: Sides) {
  const { viewer, forecast } = room;
  const sub = (t: Team) => {
    if (room.turn === t) return viewer.canPick ? "Sua vez" : "Escolhendo";
    if (viewer.team === t) return viewer.isCaptain ? "Você é o capitão" : "Seu time";
    return viewer.team ? "Adversário" : "";
  };
  const winOf = (t: Team) => {
    const a = Math.round(forecast!.winA * 100);
    return t === "A" ? a : 100 - a;
  };
  return (
    <header>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="draft-room" className="text-3xl leading-none font-bold text-cream sm:text-titulo">
          Draft Room
        </h2>
        {room.phase === "parity" ? (
          <p className="text-sm text-zinc-300">Par ou ímpar{room.round > 1 && ` (rodada ${room.round})`}</p>
        ) : (
          <div className="flex items-center gap-3">
            <span className="text-sm text-zinc-300">
              {room.picks.length}/{room.totalPicks} escolhidos
            </span>
            <span aria-hidden className="hidden gap-1 min-[430px]:flex">
              {Array.from({ length: room.totalPicks }, (_, i) => {
                const pick = room.picks[i];
                const look = pick
                  ? TONE[toneOf(pick.team)].chip
                  : i === room.picks.length
                    ? "text-zinc-100 ring-1 ring-zinc-100 ring-inset"
                    : "text-zinc-400 ring-1 ring-zinc-700 ring-inset";
                return (
                  <span key={i} className={`grid h-5 w-5 -skew-x-12 place-items-center rounded-xs font-display text-meta font-bold sm:w-7 ${look}`}>
                    {i + 1}
                  </span>
                );
              })}
            </span>
          </div>
        )}
      </div>

      {forecast && (
        <div className="mt-4">
          <div className="grid grid-cols-2 gap-4">
            {sides.map((t, i) => (
              <div key={t} className={`flex min-w-0 items-end justify-between gap-2 ${i ? "flex-row-reverse text-right" : ""}`}>
                <div className="min-w-0">
                  <h3 className="truncate font-display text-xl leading-tight font-bold text-cream uppercase sm:text-3xl">
                    Time {nameOf(t)}
                  </h3>
                  <p className="min-h-5 text-sm text-zinc-300">{sub(t)}</p>
                </div>
                <p className={`font-display text-4xl leading-none font-bold tabular-nums sm:text-6xl ${TONE[toneOf(t)].text}`}>
                  {winOf(t)}
                  <span className="text-[0.5em]">%</span>
                </p>
              </div>
            ))}
          </div>
          <div aria-hidden className="mt-2 h-5 -skew-x-12 rounded-sm bg-black p-1 ring-1 ring-zinc-700">
            <div className="relative h-full overflow-hidden rounded-xs">
              {/* As duas metades deslizam juntas até a divisa nova, com 2 px entre elas. */}
              {sides.map((t, i) => (
                <span
                  key={t}
                  style={{ transform: `translateX(calc(${winOf(sides[0])}% ${i ? "+ 1px" : "- 100% - 1px"}))` }}
                  className={`absolute inset-0 transition-transform duration-500 ease-saida motion-reduce:transition-none ${TONE[toneOf(t)].bar}`}
                />
              ))}
            </div>
          </div>
          <p className="mt-2 text-center text-sm text-zinc-300">
            <strong className="text-zinc-100">{LEVEL[forecast.level]}</strong>
            {forecast.final ? ", chance de vitória estimada" : ", chance prevista no fim do draft"}
          </p>
        </div>
      )}

      {room.numbers?.A && room.numbers.B && room.firstPick && room.picks.length === 0 && (
        <p className="mt-4 rounded-controle border border-zinc-700 bg-zinc-900 px-3 py-2 text-center text-sm text-zinc-200">
          {nameOf("A")} jogou <strong>{room.numbers.A}</strong> e {nameOf("B")} jogou <strong>{room.numbers.B}</strong>: soma{" "}
          {room.numbers.A + room.numbers.B} ({(room.numbers.A + room.numbers.B) % 2 ? "ímpar" : "par"}).{" "}
          <strong>Time {nameOf(room.firstPick)}</strong> escolhe primeiro.
        </p>
      )}
    </header>
  );
}

/* ---------------------------------------------------------------- par ou ímpar */

function Parity({ lobbyId, room, sides, toneOf, nameOf }: Sides & { lobbyId: string }) {
  const [state, action] = useActionState<FormState, FormData>(submitParity, {});
  return (
    <div className="mt-5">
      <Duel
        room={room}
        sides={sides}
        toneOf={toneOf}
        middle="ou"
        caption={(t) => (
          <>
            <span className={`block font-display text-2xl leading-none font-bold sm:text-titulo ${TONE[toneOf(t)].text}`}>
              {room.evenTeam === t ? "PAR" : "ÍMPAR"}
            </span>
            <span className="mt-1 block truncate font-semibold text-zinc-100">Time {nameOf(t)}</span>
            <span className="block text-sm text-zinc-300">{room.chosen[t] ? "Já escolheu" : "Escolhendo"}</span>
          </>
        )}
      />
      <div className="mx-auto mt-5 max-w-xl text-center">
        <p className="text-sm text-zinc-300">
          Cada capitão escolhe um número de 1 a 5 em segredo. Se a soma der par, quem ficou com PAR escolhe o primeiro jogador.
        </p>
        {room.viewer.canChooseNumber && (
          <form action={action} className="mt-4">
            <input type="hidden" name="id" value={lobbyId} />
            <p id="seu-numero" className="font-display text-xl font-bold text-cream uppercase">
              Seu número
            </p>
            <div role="group" aria-labelledby="seu-numero" className="mt-2 flex justify-center gap-2 sm:gap-3">
              {DRAFT_NUMBERS.map((n) => (
                <SubmitButton
                  key={n}
                  name="number"
                  value={String(n)}
                  className="size-13 rounded-controle border border-amber-500 bg-zinc-900 font-display text-3xl font-bold text-amber-300 hover:bg-amber-500 hover:text-zinc-950 sm:size-16"
                >
                  {n}
                </SubmitButton>
              ))}
            </div>
          </form>
        )}
        {room.myNumber !== null && (
          <p className="mt-4 font-semibold text-zinc-100">Você escolheu {room.myNumber}. Esperando o outro capitão.</p>
        )}
        {state.error && (
          <div className="mt-4 text-left">
            <Alert kind="error">
              {state.error}
            </Alert>
          </div>
        )}
      </div>
    </div>
  );
}

/** Os dois capitães frente a frente: abre no par ou ímpar e fecha com os times prontos. */
function Duel({
  room,
  sides,
  toneOf,
  middle,
  caption,
}: Omit<Sides, "nameOf"> & { middle: string; caption: (t: Team) => ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4">
      {sides.map((t, i) => (
        <div
          key={t}
          data-abre={i ? "direita" : "esquerda"}
          className={`flex min-w-0 flex-col items-center gap-3 rounded-cartao border p-3 text-center sm:flex-row sm:p-4 ${TONE[toneOf(t)].box} ${
            i ? "order-3 sm:flex-row-reverse sm:text-right" : "sm:text-left"
          }`}
        >
          <Photo player={room.players[room.teams[t].captainId]} className={`size-20 rounded-controle text-5xl sm:size-28 ${TONE[toneOf(t)].photo}`} />
          <div className="max-w-full min-w-0">{caption(t)}</div>
        </div>
      ))}
      <span aria-hidden data-abre="meio" className="order-2 font-display text-2xl font-bold text-zinc-300 uppercase sm:text-heroi">
        {middle}
      </span>
    </div>
  );
}

/**
 * Foto do perfil (upload ou Steam) ou a inicial do nick, também quando a foto
 * não carrega. O tamanho e o canto vêm de `className`.
 */
function Photo({ player, className }: { player: DraftRoomPlayer | undefined; className: string }) {
  const url = player?.avatarUrl;
  const [broken, setBroken] = useState<string | null>(null);
  if (url && broken !== url)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        // A foto pode ter falhado antes de o React assumir a página: aí não há onError.
        ref={(el) => {
          if (el?.complete && !el.naturalWidth) setBroken(url);
        }}
        data-foto
        src={url}
        onError={() => setBroken(url)}
        alt=""
        decoding="async"
        referrerPolicy="no-referrer"
        className={`shrink-0 object-cover ${className}`}
      />
    );
  return (
    <span aria-hidden data-foto className={`grid shrink-0 place-items-center font-display font-bold text-zinc-200 ${className}`}>
      {(player?.nickname ?? "?").slice(0, 1).toUpperCase()}
    </span>
  );
}

/* ---------------------------------------------------------------- times */

function TeamPanel({
  team,
  room,
  cards,
  meId,
  name,
  tone,
  onTurn,
  className,
}: {
  team: DraftRoomTeam;
  room: DraftRoomView;
  cards: Cards;
  meId: string;
  name: string;
  tone: Tone;
  onTurn: boolean;
  className: string;
}) {
  const look = TONE[tone];
  const size = room.totalPicks / 2 + 1;
  const count = team.playerIds.length;
  const tracked = CS_ROLES.filter((r) => team.covered.includes(r.key) || team.missing.includes(r.key));
  return (
    <section aria-label={`Time ${name}`} className={`min-w-0 rounded-cartao border p-2 sm:p-3 ${look.box} ${onTurn ? look.turn : ""} ${className}`}>
      <div className="mb-2 flex items-end justify-between gap-2 px-1">
        <p className={`text-sm font-semibold ${look.text}`}>{onTurn ? "Na vez" : count === size ? "Completo" : `${count} de ${size}`}</p>
        {team.rating && (
          <p className="text-right text-meta text-zinc-300">
            <span className="block font-display text-2xl leading-none font-bold text-zinc-100 tabular-nums">{dec(team.rating.avg, 2)}</span>
            Rating médio
            {team.rating.players < count && <span className="block">de {team.rating.players} com Rating</span>}
          </p>
        )}
      </div>
      <ul className="grid grid-cols-1 gap-1.5">
        {team.playerIds.map((id) => {
          const p = room.players[id];
          const key = team.assigned[id] ?? p?.roles.main;
          // Ao lado de "Capitão" só cabe o nome curto da função.
          const role = (id === team.captainId ? CS_ROLES.find((r) => r.key === key)?.short : roleLabel(key)) ?? "Não informada";
          return (
            <li key={id} data-vaga={id} className={`relative rounded-controle ${look.slot}`}>
              {/* A linha inteira abre o card de stats. */}
              <PlayerHoverCard
                card={cards[id]}
                className="[&>button]:absolute [&>button]:inset-0 [&>button]:m-0 [&>button]:size-full [&>button]:justify-end [&>button]:rounded-controle [&>button]:bg-transparent [&>button]:pr-2 [&>button]:text-zinc-400 [&>button>svg]:hidden sm:[&>button>svg]:block"
              >
                <span className="flex min-h-12 items-center gap-2 pr-1 sm:min-h-13 sm:pr-7">
                  <Photo player={p} className={`size-10 rounded-l-controle text-2xl sm:size-13 ${look.photo}`} />
                  <span className="min-w-0">
                    <span className={`block truncate font-display text-lg leading-tight font-bold ${id === meId ? "text-amber-300" : "text-zinc-100"}`}>
                      {p?.nickname ?? "?"}
                    </span>
                    <span className="block truncate text-meta text-zinc-300">
                      {id === team.captainId && <strong className="text-zinc-100">Capitão · </strong>}
                      <span className="sr-only">Função: </span>
                      {role}
                    </span>
                  </span>
                </span>
              </PlayerHoverCard>
            </li>
          );
        })}
        {Array.from({ length: size - count }, (_, i) => (
          <li key={`vaga-${i}`} className="grid min-h-6 place-items-center rounded-controle bg-black/30 text-meta text-zinc-400 sm:min-h-13">
            Vaga {count + i + 1}
          </li>
        ))}
      </ul>
      <ul aria-label="Funções cobertas" className="mt-3 flex flex-wrap gap-x-2.5 gap-y-1 px-1 text-meta">
        {tracked.map((r) => {
          const ok = team.covered.includes(r.key);
          return (
            <li key={r.key} className={`inline-flex items-center gap-0.5 ${ok ? `font-semibold ${look.text}` : "text-zinc-400"}`}>
              {ok && <Icon name="ok" className="size-3.5" />}
              {r.short}
              <span className="sr-only">{ok ? ": coberta" : ": sem ninguém ainda"}</span>
            </li>
          );
        })}
      </ul>
      {team.alerts.map((a) => (
        <p key={a.kind} className="mt-2 rounded-controle bg-black/30 px-2 py-1.5 text-meta text-zinc-200">
          {a.text}
        </p>
      ))}
    </section>
  );
}

/* ---------------------------------------------------------------- escolha */

function Pool({
  lobbyId,
  matchId,
  room,
  cards,
  nameOf,
}: {
  lobbyId: string;
  matchId: string;
  room: DraftRoomView;
  cards: Cards;
  nameOf: (t: Team) => string;
}) {
  const [state, action] = useActionState<FormState, FormData>(draftPick, {});
  const [picked, setPicked] = useState<string | null>(null);
  // O erro some quando a pessoa seleciona de novo.
  const [seen, setSeen] = useState(state);
  const call = useRef<HTMLHeadingElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const can = room.viewer.canPick;
  // A seleção só vale na minha vez e enquanto o jogador está disponível.
  const selected = can && picked && room.available.includes(picked) ? room.players[picked] : null;
  const error = state !== seen ? state.error : undefined;

  const card = (id: string) => document.getElementById(`carta-${id}`);
  const select = (id: string, keyboard: boolean) => {
    setSeen(state);
    setPicked(selected?.id === id ? null : id);
    // Pelo teclado, o foco segue para o botão de confirmar.
    if (keyboard && selected?.id !== id) requestAnimationFrame(() => confirm.current?.focus({ preventScroll: true }));
  };
  const cancel = () => {
    setPicked(null);
    if (picked) card(picked)?.focus();
  };

  // Depois da escolha o botão some: o foco volta para o título, não para o começo da página.
  const count = room.picks.length;
  const before = useRef(count);
  useEffect(() => {
    if (before.current !== count && document.activeElement === document.body) call.current?.focus({ preventScroll: true });
    before.current = count;
  }, [count]);

  return (
    <div onKeyDown={(e) => {
        // Com o card de stats aberto, o Esc fecha só ele.
        if (e.key === "Escape" && selected && !document.body.hasAttribute("data-stats-focus")) cancel();
      }}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 ref={call} tabIndex={-1} className="font-display text-2xl font-bold text-cream uppercase outline-none">
          {room.phase === "parity" ? "Jogadores disponíveis" : can ? "Sua vez de escolher" : `Vez do time ${room.turn ? nameOf(room.turn) : "?"}`}
        </h3>
        <p className="text-sm text-zinc-300">
          {room.phase === "parity"
            ? "As escolhas começam depois do par ou ímpar."
            : can
              ? "Selecione um jogador e confirme."
              : "As escolhas aparecem ao vivo."}
        </p>
      </div>
      {/* Só vem para o capitão da vez. Com um jogador só, não há o que sugerir. */}
      {can && room.suggestions && room.available.length > 1 && (
        <details open className="mb-4 rounded-cartao border border-zinc-700 bg-black/30">
          <summary className="min-h-11 cursor-pointer px-3 py-2.5 text-sm font-semibold text-zinc-100 hover:text-amber-300">
            Sugestões do motor
          </summary>
          <div className="px-3 pb-3">
            <p className="mb-2.5 text-sm text-zinc-300">
              Primeiro o equilíbrio previsto, depois as funções do seu time. Você pode escolher qualquer jogador.
            </p>
            <ol className="grid gap-2 lg:grid-cols-3">
              {room.suggestions.map((s, i) => {
                const on = selected?.id === s.playerId;
                return (
                  <li key={s.playerId}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={(e) => select(s.playerId, e.detail === 0)}
                      className={`flex h-full w-full flex-col rounded-controle border px-3 py-2 text-left text-sm text-zinc-300 ${
                        on ? "border-amber-400 bg-amber-950" : "border-zinc-700 bg-zinc-900 hover:border-amber-500"
                      }`}
                    >
                      <span className="block font-display text-xl leading-tight font-bold text-cream">
                        <span className="text-amber-300">{i + 1}.</span> {room.players[s.playerId].nickname}
                      </span>
                      <span className="mt-0.5 block">{s.reason}</span>
                      {s.rivalRoles.length > 0 && (
                        <span className="mt-1 block text-zinc-100">
                          No time {nameOf(other(room.turn!))}, cobriria {roleNames(s.rivalRoles)}.
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </details>
      )}
      <ul
        className={`grid gap-2.5 sm:grid-cols-2 sm:gap-4 ${
          // No par ou ímpar não há times dos lados: a lista usa a largura toda.
          room.phase === "parity" ? "lg:grid-cols-4" : "lg:grid-cols-3 xl:grid-cols-2 min-[84rem]:grid-cols-3"
        }`}
      >
        {room.available.map((id) => {
          const p = room.players[id];
          const on = selected?.id === id;
          return (
            <li key={id} data-carta={id} className="group/carta rounded-cartao perspective-[50rem]" {...(can ? tilt : {})}>
              <div
                className={`relative h-full rounded-cartao border bg-linear-to-b transition-[border-color,transform] duration-200 ease-saida motion-reduce:transform-none! motion-reduce:transition-none ${
                  on
                    ? "border-amber-400 from-amber-900 to-amber-950 ring-1 ring-amber-400"
                    : `border-zinc-700 from-superficie-alta to-zinc-900 ${can ? "hover:border-amber-500" : ""}`
                } ${can ? "transform-[rotateX(var(--rx,0deg))_rotateY(var(--ry,0deg))]" : ""}`}
              >
                {can ? (
                  <button
                    id={`carta-${id}`}
                    type="button"
                    aria-pressed={on}
                    onClick={(e) => select(id, e.detail === 0)}
                    className="block w-full rounded-cartao text-left"
                  >
                    <span className="sr-only">Selecionar </span>
                    <CardFace p={p} />
                  </button>
                ) : (
                  <CardFace p={p} />
                )}
                {/* Só o ícone abre o card de stats: a carta inteira abriria por cima das outras a cada passada do mouse. */}
                <PlayerHoverCard
                  card={cards[id]}
                  className="absolute right-1 bottom-1 gap-0! sm:top-14 sm:bottom-auto [&>button]:m-0 [&>button]:size-11 [&>button]:text-zinc-300"
                >
                  {null}
                </PlayerHoverCard>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Fica preso embaixo da tela; no celular, acima do menu fixo. */}
      {(selected || error) && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 mt-4 md:bottom-4 [&_button]:scroll-m-0!">
          {error && (
            <div className="mb-2 shadow-lg">
              <Alert kind="error">
                {error}
              </Alert>
            </div>
          )}
          {selected && (
            <form
              action={action}
              className="mx-auto flex max-w-xl items-center gap-2 rounded-cartao border border-amber-500 bg-linear-to-b from-amber-950 to-zinc-950 p-2.5 min-[360px]:pl-4 shadow-[0_16px_32px_rgb(0_0_0/0.8)] sm:gap-3"
            >
              <input type="hidden" name="id" value={lobbyId} />
              <input type="hidden" name="playerId" value={selected.id} />
              {/* A escolha só vale para esta vez: se o pedido atrasar, o servidor recusa. */}
              <input type="hidden" name="matchId" value={matchId} />
              <input type="hidden" name="pickNo" value={room.picks.length + 1} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-2xl leading-tight font-bold text-cream">{selected.nickname}</span>
                <span className="block text-sm text-zinc-300">Escolha definitiva</span>
              </span>
              <Button variant="leve" type="button" onClick={cancel} className="px-2! min-[360px]:px-3!">
                Cancelar
              </Button>
              <SubmitButton ref={confirm} pending="Escolhendo…" className={buttonClass("principal")}>
                Escolher
              </SubmitButton>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

/** Frente da carta. Deitada no celular, em pé no computador. */
function CardFace({ p }: { p: DraftRoomPlayer }) {
  const main = roleLabel(p.roles.main);
  const alt = roleLabel(p.roles.alt);
  const faixa = p.rating ? faixaRating(p.rating.avg) : null;
  const fewData = p.played > 0 && p.played < MIN_MATCHES_FOR_AVERAGES;
  return (
    <span className="flex min-h-28 gap-3 sm:block sm:min-h-0">
      <Photo
        player={p}
        className="w-16 self-stretch min-[360px]:w-24 rounded-l-cartao bg-zinc-800 text-5xl min-[360px]:text-6xl sm:size-24 sm:rounded-none sm:rounded-tl-cartao sm:rounded-br-cartao"
      />
      <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] content-between gap-x-2 py-2.5 pr-3 sm:block sm:p-0">
        <span className="min-w-0 sm:block sm:px-3 sm:pt-2">
          <span className="block truncate font-display text-2xl leading-tight font-bold text-cream">{p.nickname}</span>
          <span className="block truncate text-sm text-zinc-300">
            {main ? (
              <>
                <span className="font-semibold text-zinc-100">{main}</span>
                {alt && ` / ${alt}`}
              </>
            ) : (
              "Função não informada"
            )}
          </span>
        </span>
        <span className="text-right text-meta text-zinc-300 sm:absolute sm:top-2.5 sm:right-3">
          <span className="block font-display text-3xl leading-none font-bold text-amber-300 tabular-nums">{p.rp}</span>RP
          {fewData && <span className="block sm:hidden">Poucos dados</span>}
        </span>
        {fewData && <span className="absolute top-14 left-27 hidden w-16 text-meta text-zinc-300 sm:block">Poucos dados</span>}
        {p.played === 0 ? (
          <span className="col-span-2 mr-10 flex items-center text-sm text-zinc-300 sm:mt-2 sm:mr-0 sm:min-h-14 sm:border-t sm:border-zinc-700 sm:px-3">
            Ainda sem partidas válidas
          </span>
        ) : (
          <span className="col-span-2 mr-10 grid grid-cols-[repeat(4,auto)] min-[360px]:grid-cols-[1.5fr_1fr_1fr_0.9fr] gap-x-1 sm:mt-2 sm:mr-0 sm:min-h-14 sm:items-center sm:border-t sm:border-zinc-700 sm:px-3 sm:text-center">
            <Stat
              value={p.rating ? `${dec(p.rating.avg, 2)}${p.rating.eligible && faixa?.estrela ? " ★" : ""}` : "–"}
              label={p.rating && !p.rating.eligible ? "Provisório" : "Rating"}
              // Provisório (menos de 5 partidas válidas) fica sem a cor da faixa, como no ranking.
              className={p.rating?.eligible ? faixa?.texto : "text-zinc-300"}
            />
            <Stat value={p.adr === null ? "–" : dec(p.adr, 1)} label="ADR" />
            <Stat value={p.kd === null ? "–" : dec(p.kd, 2)} label="K/D" />
            <Stat value={String(p.played)} label={p.played === 1 ? "Jogo" : "Jogos"} />
          </span>
        )}
      </span>
    </span>
  );
}

function Stat({ value, label, className = "text-zinc-100" }: { value: string; label: string; className?: string }) {
  return (
    <span className="min-w-0">
      <span className={`block font-display text-lg leading-tight font-bold whitespace-nowrap tabular-nums ${className}`}>{value}</span>
      <span className="block text-meta whitespace-nowrap text-zinc-300">{label}</span>
    </span>
  );
}

/* ---------------------------------------------------------------- times fechados */

function Closed({ lobbyId, room, sides, toneOf, nameOf, vetoStarts }: Sides & { lobbyId: string; vetoStarts: Team | null }) {
  return (
    <div className="text-center">
      <Duel
        room={room}
        sides={sides}
        toneOf={toneOf}
        middle="VS"
        caption={(t) => (
          <>
            <span className={`block truncate font-display text-xl font-bold uppercase sm:text-2xl ${TONE[toneOf(t)].text}`}>{nameOf(t)}</span>
            <span className="block text-sm text-zinc-300">Capitão</span>
          </>
        )}
      />
      <div data-abre="texto">
        <h3 className="mt-5 font-display text-3xl font-bold text-cream uppercase">Times fechados</h3>
        {vetoStarts && (
          <p className="mt-1 text-zinc-200">
            Começa o veto: <strong>Time {nameOf(vetoStarts)}</strong>
          </p>
        )}
        {room.viewer.canConfirm ? (
          <>
            <p className="mt-1 text-sm text-zinc-300">Confira os times e confirme para seguir ao veto de mapas.</p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <form action={confirmTeams}>
                <input type="hidden" name="id" value={lobbyId} />
                <SubmitButton pending="Confirmando…" className={buttonClass("principal", "lg")}>
                  Confirmar times
                </SubmitButton>
              </form>
              <Undo lobbyId={lobbyId} />
            </div>
          </>
        ) : (
          <p className="mt-1 text-sm text-zinc-300">O organizador confere e confirma para seguir ao veto de mapas.</p>
        )}
      </div>
    </div>
  );
}

/** Desfazer apaga todas as escolhas, então pede confirmação. */
function Undo({ lobbyId }: { lobbyId: string }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <Button variant="leve" type="button" onClick={() => setAsking(true)}>
        Desfazer times
      </Button>
    );
  return (
    <div role="group" aria-label="Desfazer times" className="flex flex-wrap items-center justify-center gap-2">
      <p className="text-sm text-zinc-200">Isso apaga todas as escolhas do draft.</p>
      <form action={undoTeams}>
        <input type="hidden" name="id" value={lobbyId} />
        <SubmitButton autoFocus pending="Desfazendo…" className={buttonClass("perigo")}>
          Apagar e desfazer
        </SubmitButton>
      </form>
      <Button variant="leve" type="button" onClick={() => setAsking(false)}>
        Voltar
      </Button>
    </div>
  );
}
