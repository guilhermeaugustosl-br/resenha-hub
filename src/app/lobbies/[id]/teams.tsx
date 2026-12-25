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
import { buttonClass } from "@/components/ui";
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
  players,
  captain,
  win,
  props,
}: {
  label: string;
  players: TeamPlayer[];
  captain: string | null;
  win: number | null;
  props: Props;
}) {
  const sorted = [...players].sort(
    (a, b) => displayRating(b.mu, b.sigma) - displayRating(a.mu, a.sigma),
  );
  // O time de quem vê fica dourado; o outro, neutro.
  const mine = players.some((p) => p.playerId === props.meId);
  return (
    <div className={`painel p-4 ${mine ? "border-amber-700" : ""}`}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className={`min-w-0 font-display text-xl leading-tight font-bold wrap-break-word uppercase ${mine ? "text-amber-300" : "text-zinc-100"}`}>{label}</h3>
        {win !== null && (
          <span className="shrink-0 text-sm text-zinc-300">chance {pct(win)}</span>
        )}
      </div>
      <RoleComposition players={sorted.map((p) => props.cards?.[p.playerId]?.roles ?? NO_ROLES)} className="mb-2" />
      <ul className="divide-y divide-zinc-800">
        {sorted.map((p) => (
          <li
            key={p.playerId}
            className="-mx-2 flex min-h-13 items-center gap-3 rounded-[2px] px-2 py-1.5"
          >
            <PlayerHoverCard card={props.cards?.[p.playerId]} className="min-w-0 flex-1">
              <span
                className={`flex items-center gap-2 text-base font-medium ${p.playerId === props.meId ? "text-amber-300" : "text-zinc-100"}`}
              >
                <span className="truncate">{p.nickname}</span>
                {p.playerId === captain && (
                  <span className="shrink-0 rounded-controle bg-superficie-alta px-2 py-0.5 text-meta font-semibold text-zinc-300">
                    capitão
                  </span>
                )}
              </span>
              <RoleTags roles={props.cards?.[p.playerId]?.roles ?? NO_ROLES} />
            </PlayerHoverCard>
            <span
              className="shrink-0 text-sm text-zinc-300 tabular-nums"
              title="RP"
            >
              {toRp(props.cards?.[p.playerId]?.rating ?? displayRating(p.mu, p.sigma))} RP
            </span>
            {props.editing && !props.draft && props.canPickCaptains && p.playerId !== captain && (
              <form action={setTeamCaptain}>
                <input type="hidden" name="id" value={props.lobbyId} />
                <input type="hidden" name="playerId" value={p.playerId} />
                <button
                  className="-my-1.5 -mr-2 min-h-11 rounded-controle px-2 text-sm font-medium text-amber-300 hover:text-amber-200"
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
    "min-h-11 w-full min-w-0 rounded-controle border border-linha-campo bg-zinc-950 px-3 text-base text-zinc-100 focus:border-amber-500 sm:w-auto sm:flex-1";

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title text-xl">Times</h2>
        {props.vetoStarts && (
          <p className="text-sm text-zinc-300">
            Começa o veto:{" "}
            <strong className="font-semibold text-zinc-100">Time {props.vetoStarts === "A" ? capA : capB}</strong>
          </p>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <TeamCard
          label={`Time ${capA}`}
          players={a}
          captain={props.captainA}
          win={winA}
          props={props}
        />
        <TeamCard
          label={`Time ${capB}`}
          players={b}
          captain={props.captainB}
          win={winA === null ? null : 1 - winA}
          props={props}
        />
      </div>

      {props.editing && (
        <div className="painel flex flex-col gap-4 p-4 sm:p-6">
          {!props.draft && (
          <form
            action={swapTeamPlayers}
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            {hidden("id", props.lobbyId)}
            <span className="text-sm font-medium text-zinc-100">Trocar</span>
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
            <span className="text-sm text-zinc-300">por</span>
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
            <SubmitButton className={buttonClass("secundario")}>
              Trocar
            </SubmitButton>
          </form>
          )}
          <div className="flex flex-wrap gap-3">
            <form action={confirmTeams}>
              {hidden("id", props.lobbyId)}
              <SubmitButton pending="Confirmando…" className={buttonClass()}>
                Confirmar times
              </SubmitButton>
            </form>
            {!props.draft && (
              <form action={reshuffleTeams}>
                {hidden("id", props.lobbyId)}
                <SubmitButton pending="Sorteando…" className={buttonClass("secundario")}>
                  Sortear de novo
                </SubmitButton>
              </form>
            )}
            <form action={undoTeams}>
              {hidden("id", props.lobbyId)}
              <SubmitButton className={buttonClass("leve")}>
                Desfazer times
              </SubmitButton>
            </form>
          </div>
          {props.draft ? (
            <p className="text-sm leading-relaxed text-zinc-300">
              Times escolhidos no draft pelos capitães. Para mudar, desfaça e monte de novo.
            </p>
          ) : (
          <p className="text-sm leading-relaxed text-zinc-300">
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
