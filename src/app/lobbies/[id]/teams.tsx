import { SubmitButton } from "@/components/submit-button";
import {
  confirmTeams,
  reshuffleTeams,
  setTeamCaptain,
  swapTeamPlayers,
  undoTeams,
} from "@/app/actions/lobbies";
import { displayRating, toRp } from "@/lib/balance";
import { RoleComposition, RoleTags } from "@/components/cs-roles";
import { PlayerHoverCard } from "@/components/player-hover-card";
import type { PlayerCardData } from "@/lib/player-card";

const NO_ROLES = { main: null, alt: null };

export type TeamPlayer = {
  playerId: string;
  nickname: string;
  team: "A" | "B";
  mu: number;
  sigma: number;
};

type Props = {
  lobbyId: string;
  meId: string;
  players: TeamPlayer[];
  captainA: string | null;
  captainB: string | null;
  predictedWinA: number | null;
  vetoStarts: "A" | "B" | null;
  editing: boolean; // montagem aberta e quem vê pode mexer
  /** Só quem abriu o lobby troca o capitão. */
  canPickCaptains: boolean;
  /** Times saíram do draft: sem trocar, sortear ou mudar capitão (só confirmar ou desfazer). */
  draft?: boolean;
  /** Card de stats e funções por jogador (já carregado pela página). */
  cards?: Record<string, PlayerCardData>;
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

function TeamCard({
  label,
  side,
  players,
  captain,
  win,
  props,
}: {
  label: string;
  side: "A" | "B";
  players: TeamPlayer[];
  captain: string | null;
  win: number | null;
  props: Props;
}) {
  const sorted = [...players].sort(
    (a, b) => displayRating(b.mu, b.sigma) - displayRating(a.mu, a.sigma),
  );
  const accent =
    side === "A"
      ? "border-sky-700/80 bg-gradient-to-b from-sky-500/10 to-zinc-900/60"
      : "border-amber-700/80 bg-gradient-to-b from-amber-500/10 to-zinc-900/60";
  return (
    <div className={`rounded-xl border ${accent} p-4`}>
      <div className="mb-3 flex items-baseline justify-between">
        <h3 className="font-display text-xl font-bold uppercase text-cream">{label}</h3>
        {win !== null && (
          <span className="text-sm text-zinc-400">chance {pct(win)}</span>
        )}
      </div>
      <RoleComposition players={sorted.map((p) => props.cards?.[p.playerId]?.roles ?? NO_ROLES)} className="-mt-1 mb-2" />
      <ul className="flex flex-col gap-1.5">
        {sorted.map((p) => (
          <li
            key={p.playerId}
            className="flex items-center gap-2 rounded-md bg-zinc-900 px-3 py-1.5"
          >
            <PlayerHoverCard card={props.cards?.[p.playerId]} className="flex-1">
              <span
                className={`block truncate ${p.playerId === props.meId ? "font-semibold text-amber-400" : ""}`}
              >
                {p.nickname}
                {p.playerId === captain && (
                  <span className="ml-2 rounded bg-zinc-700 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide">
                    capitão
                  </span>
                )}
              </span>
              <RoleTags roles={props.cards?.[p.playerId]?.roles ?? NO_ROLES} />
            </PlayerHoverCard>
            <span
              className="text-xs text-zinc-500 tabular-nums"
              title="RP"
            >
              {toRp(props.cards?.[p.playerId]?.rating ?? displayRating(p.mu, p.sigma))}
            </span>
            {props.editing && !props.draft && props.canPickCaptains && p.playerId !== captain && (
              <form action={setTeamCaptain}>
                <input type="hidden" name="id" value={props.lobbyId} />
                <input type="hidden" name="playerId" value={p.playerId} />
                <button
                  className="-my-1.5 -mr-2 min-h-9 rounded px-2 text-xs text-zinc-400 hover:text-amber-400"
                  aria-label={`Fazer ${p.nickname} capitão`}
                >
                  capitão
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Teams(props: Props) {
  const a = props.players.filter((p) => p.team === "A");
  const b = props.players.filter((p) => p.team === "B");
  const capA =
    props.players.find((p) => p.playerId === props.captainA)?.nickname ?? "A";
  const capB =
    props.players.find((p) => p.playerId === props.captainB)?.nickname ?? "B";
  const winA = props.predictedWinA;
  const hidden = (name: string, value: string) => (
    <input type="hidden" name={name} value={value} />
  );
  const select =
    "rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm";

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title text-lg">Times</h2>
        {props.vetoStarts && (
          <p className="text-sm text-zinc-400">
            Começa o veto:{" "}
            <strong>Time {props.vetoStarts === "A" ? capA : capB}</strong>
          </p>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TeamCard
          label={`Time ${capA}`}
          side="A"
          players={a}
          captain={props.captainA}
          win={winA}
          props={props}
        />
        <TeamCard
          label={`Time ${capB}`}
          side="B"
          players={b}
          captain={props.captainB}
          win={winA === null ? null : 1 - winA}
          props={props}
        />
      </div>

      {props.editing && (
        <div className="flex flex-col gap-4 rounded-xl border border-zinc-800 p-4">
          {!props.draft && (
          <form
            action={swapTeamPlayers}
            className="flex flex-wrap items-center gap-2"
          >
            {hidden("id", props.lobbyId)}
            <span className="text-sm text-zinc-400">Trocar</span>
            <select
              name="fromA"
              className={select}
              aria-label={`Jogador do time ${capA}`}
            >
              {a.filter((p) => p.playerId !== props.captainA).map((p) => (
                <option key={p.playerId} value={p.playerId}>
                  {p.nickname}
                </option>
              ))}
            </select>
            <span className="text-sm text-zinc-400">por</span>
            <select
              name="fromB"
              className={select}
              aria-label={`Jogador do time ${capB}`}
            >
              {b.filter((p) => p.playerId !== props.captainB).map((p) => (
                <option key={p.playerId} value={p.playerId}>
                  {p.nickname}
                </option>
              ))}
            </select>
            <SubmitButton className="min-h-10 rounded-md border border-zinc-700 px-3 py-1.5 text-sm btn bg-zinc-900/40 hover:border-amber-500 hover:text-amber-300">
              Trocar
            </SubmitButton>
          </form>
          )}
          <div className="flex flex-wrap gap-3">
            <form action={confirmTeams}>
              {hidden("id", props.lobbyId)}
              <SubmitButton pending="Confirmando…" className="rounded-md bg-amber-500 px-4 py-2 btn btn-glow text-zinc-950 hover:bg-amber-400">
                Confirmar times
              </SubmitButton>
            </form>
            {!props.draft && (
              <form action={reshuffleTeams}>
                {hidden("id", props.lobbyId)}
                <SubmitButton pending="Sorteando…" className="rounded-md border border-zinc-700 px-4 py-2 btn bg-zinc-900/40 hover:border-amber-500 hover:text-amber-300">
                  Sortear de novo
                </SubmitButton>
              </form>
            )}
            <form action={undoTeams}>
              {hidden("id", props.lobbyId)}
              <button className="rounded-md px-4 py-2 text-sm text-zinc-400 hover:text-red-400">
                Desfazer times
              </button>
            </form>
          </div>
          {props.draft ? (
            <p className="text-xs text-zinc-500">
              Times escolhidos no draft pelos capitães. Para mudar, desfaça e monte de novo.
            </p>
          ) : (
          <p className="text-xs text-zinc-500">
            Os capitães ficam em times opostos e não trocam de time; só eles
            fazem o veto. Os times saem da divisão mais equilibrada pelo RP de cada um.
            Enquanto todo mundo tem RP inicial, o resultado é quase um
            sorteio; ele melhora a cada partida registrada.
          </p>
          )}
        </div>
      )}
    </section>
  );
}
