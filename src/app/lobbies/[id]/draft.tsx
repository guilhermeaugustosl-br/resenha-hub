"use client";

import { useActionState } from "react";
import { draftPick, resetParity, submitParity } from "@/app/actions/lobbies";
import type { FormState } from "@/app/actions/types";
import { PlayerAvatar } from "@/components/player-avatar";
import { SubmitButton } from "@/components/submit-button";
import type { DraftView } from "@/lib/draft-db";
import { RoleComposition, RoleTags } from "@/components/cs-roles";
import { PlayerHoverCard } from "@/components/player-hover-card";
import type { PlayerCardData } from "@/lib/player-card";

const NO_ROLES = { main: null, alt: null };

type P = { playerId: string; nickname: string; avatarUrl: string | null };
type Team = "A" | "B";

/**
 * Draft dos capitães: par ou ímpar secreto e escolhas alternadas. Todo mundo
 * acompanha em tempo real (LiveRefresh escuta match_drafts e match_draft_picks).
 * Quem decide a vez, o resultado e se a escolha vale é sempre o servidor.
 */
export function Draft({
  lobbyId,
  meId,
  view,
  captain,
  teamName,
  players,
  cards = {},
  canManage,
}: {
  lobbyId: string;
  meId: string;
  view: DraftView;
  captain: Record<Team, string | null>;
  teamName: Record<Team, string>;
  /** Confirmados do lobby. */
  players: P[];
  /** Card de stats e funções por jogador (já carregado pela página). */
  cards?: Record<string, PlayerCardData>;
  canManage: boolean;
}) {
  const [pState, pAction] = useActionState<FormState, FormData>(submitParity, {});
  const [kState, kAction] = useActionState<FormState, FormData>(draftPick, {});
  const myTeam: Team | null = captain.A === meId ? "A" : captain.B === meId ? "B" : null;
  const byId = new Map(players.map((p) => [p.playerId, p]));
  const picked = new Set(view.picks.map((p) => p.playerId));
  const teamOf = (t: Team) => [
    ...(captain[t] ? [captain[t]!] : []),
    ...view.picks.filter((p) => p.team === t).map((p) => p.playerId),
  ];
  const available = players.filter((p) => p.playerId !== captain.A && p.playerId !== captain.B && !picked.has(p.playerId));
  const total = Math.max(0, players.length - 2);
  const myTurn = view.turn !== null && view.turn === myTeam;
  const rolesOf = (id: string) => cards[id]?.roles ?? NO_ROLES;
  const parityOf = (t: Team) => (view.evenTeam === t ? "PAR" : "ÍMPAR");

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-amber-700/60 bg-amber-500/5 p-4" aria-live="polite">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title">Draft dos capitães</h2>
        <span className="text-sm text-zinc-400">
          {view.phase === "parity"
            ? `Par ou ímpar${view.round > 1 ? ` (rodada ${view.round})` : ""}`
            : `${view.picks.length}/${total} escolhidos`}
        </span>
      </div>

      {view.phase === "parity" && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-zinc-300">
            Cada capitão escolhe um número de 1 a 5 em segredo. A soma decide: se der par, quem ficou com{" "}
            <strong>PAR</strong> escolhe o primeiro jogador.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["A", "B"] as const).map((t) => (
              <div key={t} className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
                <p className="font-semibold text-zinc-100">
                  Time {teamName[t]} <span className="ml-1 rounded bg-zinc-800 px-1.5 py-0.5 text-xs text-amber-300">{parityOf(t)}</span>
                </p>
                <p className="text-sm text-zinc-400">
                  {view.chosen[t] ? "✔ já escolheu (número escondido)" : "escolhendo…"}
                </p>
              </div>
            ))}
          </div>
          {myTeam && !view.chosen[myTeam] && (
            <form action={pAction} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={lobbyId} />
              <span className="text-sm text-zinc-300">Seu número:</span>
              {[1, 2, 3, 4, 5].map((n) => (
                <SubmitButton
                  key={n}
                  name="number"
                  value={String(n)}
                  className="size-11 rounded-md border border-amber-600/70 font-display text-xl font-bold text-amber-300 hover:bg-amber-500/20"
                >
                  {n}
                </SubmitButton>
              ))}
            </form>
          )}
          {myTeam && view.chosen[myTeam] && view.myNumber && (
            <p className="text-sm text-zinc-400">Você escolheu {view.myNumber}. Esperando o outro capitão.</p>
          )}
          {pState.error && <p role="alert" className="text-sm text-red-400">{pState.error}</p>}
        </div>
      )}

      {view.numbers && view.firstPick && (
        <p className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-sm text-zinc-200">
          {teamName.A} jogou <strong>{view.numbers.A}</strong> e {teamName.B} jogou <strong>{view.numbers.B}</strong>:
          soma {(view.numbers.A ?? 0) + (view.numbers.B ?? 0)} ({((view.numbers.A ?? 0) + (view.numbers.B ?? 0)) % 2 === 0 ? "par" : "ímpar"}).{" "}
          <strong className="text-amber-300">Time {teamName[view.firstPick]}</strong> escolhe primeiro.
        </p>
      )}

      {view.phase !== "parity" && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["A", "B"] as const).map((t) => (
              <div
                key={t}
                className={`rounded-xl border p-3 ${view.turn === t ? "border-amber-500 ring-1 ring-amber-500/50" : "border-zinc-800"} ${t === "A" ? "bg-sky-500/5" : "bg-amber-500/5"}`}
              >
                <p className="mb-2 flex items-center justify-between font-display text-lg font-bold uppercase text-cream">
                  Time {teamName[t]}
                  {view.turn === t && <span className="text-xs font-semibold normal-case text-amber-300">escolhendo…</span>}
                </p>
                <RoleComposition players={teamOf(t).map(rolesOf)} className="mb-2" />
                <ul className="flex flex-col gap-1.5">
                  {teamOf(t).map((id) => (
                    <li key={id} className="flex items-center gap-2 text-sm">
                      <PlayerAvatar nickname={byId.get(id)?.nickname ?? "?"} url={byId.get(id)?.avatarUrl ?? null} className="size-7 bg-zinc-800 text-xs" />
                      <PlayerHoverCard card={cards[id]} className="flex-1">
                        <span className={`block truncate ${id === meId ? "font-semibold text-amber-400" : "text-zinc-200"}`}>
                          {byId.get(id)?.nickname ?? "?"}
                          {id === captain[t] && <span className="ml-2 text-xs font-normal text-amber-300">capitão</span>}
                        </span>
                        <RoleTags roles={rolesOf(id)} />
                      </PlayerHoverCard>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {view.phase === "picking" && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-zinc-300">
                {myTurn ? (
                  <strong className="text-amber-300">Sua vez: escolha um jogador.</strong>
                ) : (
                  <>Vez do time {view.turn ? teamName[view.turn] : "?"}.</>
                )}
              </p>
              <form action={kAction} className="grid gap-2 sm:grid-cols-2">
                <input type="hidden" name="id" value={lobbyId} />
                {available.map((p) => (
                  <PlayerHoverCard
                    key={p.playerId}
                    card={cards[p.playerId]}
                    className="rounded-lg border border-zinc-800 bg-zinc-900 pr-1.5 hover:border-amber-500/60"
                  >
                    <SubmitButton
                      name="playerId"
                      value={p.playerId}
                      disabled={!myTurn}
                      className="flex min-h-11 w-full items-center gap-2 px-3 py-1 text-left text-sm disabled:cursor-default disabled:opacity-70"
                    >
                      <PlayerAvatar nickname={p.nickname} url={p.avatarUrl} className="size-7 bg-zinc-800 text-xs" />
                      <span className="min-w-0">
                        <span className="block truncate">{p.nickname}</span>
                        <RoleTags roles={rolesOf(p.playerId)} />
                      </span>
                    </SubmitButton>
                  </PlayerHoverCard>
                ))}
              </form>
              {kState.error && <p role="alert" className="text-sm text-red-400">{kState.error}</p>}
            </div>
          )}

          {view.picks.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-zinc-400">Histórico das escolhas</summary>
              <ol className="mt-2 flex flex-col gap-1 text-zinc-300">
                {view.picks.map((p) => (
                  <li key={p.pickNo}>
                    {p.pickNo}. Time {teamName[p.team]} escolheu {byId.get(p.playerId)?.nickname ?? "?"}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </>
      )}

      {canManage && view.phase !== "done" && view.picks.length === 0 && (
        <form action={resetParity} className="border-t border-zinc-800 pt-3">
          <input type="hidden" name="id" value={lobbyId} />
          <button className="text-xs text-zinc-400 hover:text-amber-300">Reiniciar o par ou ímpar (fica registrado)</button>
        </form>
      )}
    </section>
  );
}
