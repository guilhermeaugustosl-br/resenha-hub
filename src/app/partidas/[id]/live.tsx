import Link from "next/link";
import { mapImage } from "@/components/map-art";
import { TeamspeakCard } from "@/components/teamspeak-card";
import type { TsState } from "@/lib/teamspeak-db";
import { PlayerAvatar } from "@/components/player-avatar";
import { PracticeBadge } from "@/components/practice-badge";
import type { CurrentPlayer } from "@/lib/auth";
import { formatLabel, timeBR } from "@/lib/format";
import type { MatchDetail } from "@/lib/history-db";
import { canManageLobby } from "@/lib/permissions";
import {
  eventLine,
  matchPhase,
  phaseLabel,
  type MatchPhase,
  type Presence,
  type ServerSnapshot,
} from "@/lib/server-state";
import { sideLabel, type Team } from "@/lib/veto";
import { LiveRefresh } from "@/app/lobbies/[id]/live-refresh";
import { ServerTools } from "@/app/lobbies/[id]/server-load";
import { CopyButton, JoinServer, ServerPoller } from "./live-client";
import { FillCompleteButton, RequestCompleteButton } from "./complete-client";
import { arrivalTimes } from "@/lib/arrival";
import { canRequestComplete } from "@/lib/complete-db";
import { COMMITMENT } from "@/lib/commitment";

type Timeline = { id: number; kind: string; playerId: string | null; detail: string | null; createdAt: Date }[];
type Sub = {
  id: string;
  team: Team;
  outPlayerId: string;
  outNick: string;
  inPlayerId: string | null;
  requestedAt: Date | null;
  filledAt: Date | null;
};
type Connect = { name: string; address: string; command: string; steamUrl: string } | null;

const gamestateLabel: Record<string, string> = {
  none: "sem partida carregada",
  pre_veto: "carregando",
  warmup: "aquecimento",
  knife: "round faca",
  waiting_for_knife_decision: "escolha de lado após a faca",
  going_live: "começando",
  live: "ao vivo",
  pending_restore: "restaurando backup",
  post_game: "fim de jogo",
};

const presenceView: Record<Presence["state"] | "unknown" | "test", { label: string; cls: string }> = {
  connected: { label: "conectado", cls: "bg-emerald-500/15 text-emerald-300" },
  waiting: { label: "aguardando conexão", cls: "bg-zinc-800 text-zinc-400" },
  disconnected: { label: "desconectado", cls: "bg-red-500/15 text-red-300" },
  unknown: { label: "sem dado do servidor", cls: "bg-zinc-800 text-zinc-500" },
  test: { label: "jogador de teste", cls: "bg-zinc-800 text-zinc-500" },
};

const phaseTone = (p: MatchPhase) =>
  p === "live" || p === "going_live"
    ? "bg-emerald-500 text-zinc-950"
    : p === "pending_result" || p === "paused"
      ? "bg-amber-500 text-zinc-950"
      : "bg-sky-500/20 text-sky-200";

/**
 * Página da partida enquanto ela acontece (depois de "Partida liberada").
 * Tudo vem do banco (estado lido do servidor, eventos do MatchZy e linha do
 * tempo), então funciona igual depois de recarregar, voltar ou cair a internet.
 */
export function LiveMatch({
  d,
  me,
  timeline,
  connect,
  realIds,
  rcon,
  pendingCommand,
  tsUrl,
  subs,
}: {
  d: MatchDetail;
  me: CurrentPlayer;
  timeline: Timeline;
  connect: Connect;
  /** Jogadores (ids) com SteamID; os sem SteamID são de teste e não entram no servidor. */
  realIds: Set<string>;
  /** O servidor tem senha RCON no site (sem ela não dá para ler conexões). */
  rcon: boolean;
  /** Só para o organizador, enquanto a partida não foi carregada no servidor. */
  pendingCommand: string | null;
  /** Link para entrar no TeamSpeak. Nulo sem TS ligado ao site. */
  tsUrl: string | null;
  /** Vagas de complete (abertas e completadas). */
  subs: Sub[];
}) {
  const snap = (d.serverState as ServerSnapshot | null) ?? null;
  const g = snap?.get5?.matchId === d.serverMatchId ? snap.get5 : null;
  const otherMatchLoaded = !!snap?.get5 && snap.get5.matchId !== d.serverMatchId && snap.get5.gamestate !== "none";
  const kinds = new Set(timeline.map((e) => e.kind));
  const wentLive = kinds.has("going_live") || kinds.has("round_end") || d.live.round != null;
  const allScored = d.maps.length > 0 && d.maps.every((m) => m.scoreA != null && m.scoreB != null);
  const real = d.players.filter((p) => realIds.has(p.playerId));
  const phase = matchPhase({
    lobbyStatus: d.lobbyStatus,
    released: !!d.releasedAt,
    winner: d.winner,
    wentLive,
    ended: kinds.has("series_end") || allScored,
    snapshot: snap,
    serverMatchId: d.serverMatchId,
    realPlayers: real.length,
  });
  const nick = new Map([
    ...subs.map((s) => [s.outPlayerId, s.outNick] as const),
    ...d.players.map((p) => [p.playerId, p.nickname] as const),
  ]);
  const team: Record<Team, string> = { A: `Time ${d.captain.A ?? "A"}`, B: `Time ${d.captain.B ?? "B"}` };
  const mine = d.players.find((p) => p.playerId === me.id);
  const canManage = canManageLobby(me, { createdBy: d.organizerId ?? "" });
  const presenceOf = (pid: string) =>
    !realIds.has(pid) ? "test" : snap?.clientsKnown || snap?.presence?.[pid] ? (snap?.presence?.[pid]?.state ?? "waiting") : "unknown";
  const counts = { connected: 0, waiting: 0, disconnected: 0 };
  for (const p of real) {
    const s = snap?.presence?.[p.playerId]?.state ?? "waiting";
    counts[s]++;
  }

  // Lado atual: o que o servidor diz (vale depois da faca e da troca); senão o do veto.
  const currentMap = d.maps.find((m) => m.order === (d.live.map ?? 1)) ?? d.maps[0];
  const sideOf = (t: Team): string => {
    const s = t === "A" ? g?.team1?.side : g?.team2?.side;
    if (s) return s === "ct" ? "CT" : "TR";
    if (!currentMap?.teamAStartSide) return "faca decide";
    const a = currentMap.teamAStartSide;
    return t === "A" ? sideLabel[a] : sideLabel[a === "CT" ? "T" : "CT"];
  };
  // Lado que o MatchZy aceita para mim agora (antes da faca vale o que o servidor diz).
  const mySide: "CT" | "TR" | null = (() => {
    if (!mine) return null;
    const s = mine.team === "A" ? g?.team1?.side : g?.team2?.side;
    if (s) return s === "ct" ? "CT" : "TR";
    const a = currentMap?.teamAStartSide;
    if (!a) return null;
    return (mine.team === "A") === (a === "CT") ? "CT" : "TR";
  })();
  const scoreA = g?.team1?.score ?? d.live.a ?? 0;
  const scoreB = g?.team2?.score ?? d.live.b ?? 0;
  const heroImg = currentMap ? (mapImage(currentMap.slug) ?? mapImage(currentMap.name)) : null;
  const startedEvent = timeline.find((e) => e.kind === "going_live");
  const active = d.lobbyStatus === "live" && !!d.releasedAt;
  const times = d.releasedAt ? arrivalTimes(d.releasedAt) : null;
  const canRequest = active && canRequestComplete(me, { captainA: d.captainId.A ?? null, captainB: d.captainId.B ?? null });
  const openSubs = subs.filter((s) => !s.filledAt);
  const requestedFor = new Set(openSubs.filter((s) => s.requestedAt).map((s) => s.outPlayerId));
  // Quem não está na partida (e não saiu dela) pode completar uma vaga pedida.
  const canFill = active && !mine && !subs.some((s) => s.outPlayerId === me.id) && !!me.steamId64 && !me.isTest;
  const fillable = canFill ? openSubs.filter((s) => s.requestedAt) : [];

  return (
    <div className="flex flex-col gap-5">
      <LiveRefresh lobbyId={d.lobbyId} matchId={d.id} />
      <ServerPoller matchId={d.id} active={rcon && active && phase !== "pending_result"} />

      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="text-xs text-zinc-500">
          Partida #{d.serverMatchId}
          {d.organizer && ` · por ${d.organizer}`}
          {d.practice && <PracticeBadge className="ml-2" />}
        </span>
      </div>

      {/* Placar e status */}
      <section className="relative overflow-hidden rounded-2xl border border-amber-500/30 bg-zinc-950">
        {heroImg && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={heroImg} alt="" aria-hidden className="absolute inset-0 size-full object-cover opacity-50" />
        )}
        <span aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,rgb(11_9_7/0.45),#0b0907)]" />
        <div className="relative flex flex-col gap-3 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className={`rounded-full px-3 py-1 text-xs font-bold tracking-wide uppercase ${phaseTone(phase)}`} aria-live="polite">
              {(phase === "live" || phase === "going_live") && (
                <span aria-hidden className="mr-1.5 inline-block size-2 animate-pulse rounded-full bg-zinc-950 align-middle motion-reduce:animate-none" />
              )}
              {phaseLabel[phase]}
            </span>
            <span className="rounded bg-zinc-800/80 px-1.5 py-0.5 font-display text-xs font-bold tracking-wider text-zinc-200">
              {formatLabel[d.format]}
            </span>
          </div>
          <p className="eyebrow text-center text-zinc-300/90">
            {d.maps.map((m) => m.name).join(" · ")}
            {d.maps.length > 1 && d.live.map ? ` · mapa ${d.live.map} de ${d.maps.length}` : ""}
            {d.live.round ? ` · round ${d.live.round}` : ""}
          </p>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="min-w-0 text-right">
              <p className="truncate font-display text-lg font-bold uppercase text-cream sm:text-2xl">{team.A}</p>
              <p className="text-xs text-zinc-400">{sideOf("A")}</p>
            </div>
            <p className="font-display text-5xl leading-none font-bold tabular-nums text-cream drop-shadow sm:text-6xl">
              {wentLive ? scoreA : "–"}
              <span className="mx-2 text-zinc-500">:</span>
              {wentLive ? scoreB : "–"}
            </p>
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-bold uppercase text-cream sm:text-2xl">{team.B}</p>
              <p className="text-xs text-zinc-400">{sideOf("B")}</p>
            </div>
          </div>
          <p className="text-center text-xs text-zinc-400">
            {d.releasedAt && `Liberada às ${timeBR.format(d.releasedAt)}`}
            {startedEvent && ` · começou às ${timeBR.format(startedEvent.createdAt)}`}
            {!wentLive && " · o placar aparece quando o servidor confirmar o início"}
          </p>
        </div>
      </section>

      {otherMatchLoaded && (
        <p role="alert" className="rounded-xl border border-red-800 bg-red-950/50 p-3 text-sm text-red-300">
          O servidor está com outra partida carregada (#{snap?.get5?.matchId}). Nessa situação ele expulsa quem não está
          nela. {canManage ? "Use Reenviar ao servidor nas ferramentas abaixo." : "Avise o organizador."}
        </p>
      )}

      {fillable.length > 0 && (
        <section className="flex flex-col gap-3 rounded-xl border border-amber-500/60 bg-amber-500/10 p-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <h2 className="section-title text-lg">Falta jogador: bora completar?</h2>
            <p className="text-sm text-zinc-300">
              Quem clicar primeiro entra no time, no lugar de quem não veio, e joga o resto da partida valendo.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {fillable.map((s) => (
              <FillCompleteButton key={s.id} substitutionId={s.id} label={`Completar ${team[s.team]}`} />
            ))}
          </div>
        </section>
      )}

      {/* Entrar no servidor */}
      {mine && connect && active && phase !== "pending_result" && (
        <JoinServer
          matchId={d.id}
          steamUrl={connect.steamUrl}
          command={connect.command}
          mySide={mySide}
          myState={realIds.has(me.id) && snap?.clientsKnown ? (snap.presence?.[me.id]?.state ?? "waiting") : null}
          clientsKnown={!!snap?.clientsKnown}
        />
      )}

      {tsUrl && active && (
        <TeamspeakCard
          lobbyId={d.lobbyId}
          state={d.tsState as TsState | null}
          players={real}
          meId={me.id}
          canManage={canManage}
          joinUrl={tsUrl}
        />
      )}

      {/* Servidor */}
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="surface flex flex-col gap-1 p-4">
          <span className="eyebrow text-zinc-500">Conexão</span>
          {snap?.clientsKnown ? (
            <>
              <span className="font-display text-3xl font-bold tabular-nums text-cream">
                {counts.connected}/{real.length}
              </span>
              <span className="text-xs text-zinc-400">
                conectados · {counts.waiting} aguardando · {counts.disconnected} desconectado{counts.disconnected === 1 ? "" : "s"}
                {snap.bots > 0 && ` · ${snap.bots} bot${snap.bots > 1 ? "s" : ""} (não contam)`}
              </span>
            </>
          ) : (
            <span className="text-sm text-zinc-400">
              {!rcon
                ? "Sem RCON cadastrado: o site não consegue ver quem entrou."
                : snap
                  ? "O servidor não informou quem está conectado."
                  : "Lendo o servidor…"}
            </span>
          )}
        </div>
        <div className="surface flex flex-col gap-1 p-4">
          <span className="eyebrow text-zinc-500">Prontidão</span>
          <span className="text-sm text-zinc-300">
            {wentLive
              ? "Partida começou."
              : times
                ? `Aquecimento até ${timeBR.format(times.startAt)}. Aí a partida começa sozinha, ou antes, se todos digitarem .ready.`
                : "Quando todos estiverem no servidor, digitem .ready no chat."}
          </span>
          {times && (
            <span className="text-xs text-zinc-500">
              Quem não entrar até {timeBR.format(times.startAt)} perde {d.practice ? "nada (treino)" : `${COMMITMENT.noShow} pontos de comprometimento`}. Quem
              não entrar até {timeBR.format(times.kickAt)} sai da partida e a vaga abre para complete.
            </span>
          )}
          {active && (
            <span className="text-xs text-zinc-500">
              Faltou alguém? O capitão digita .complete no chat do jogo: abre a vaga no site e pausa até o substituto
              entrar. Para seguir sem ele, os dois times digitam .unpause.
            </span>
          )}
        </div>
        <div className="surface flex flex-col gap-1 p-4">
          <span className="eyebrow text-zinc-500">Servidor</span>
          <span className="text-sm text-zinc-300">
            {snap?.error
              ? snap.refused
                ? "Senha RCON recusada: o site parou de consultar."
                : `Sem resposta (${snap.error.slice(0, 60)})`
              : g
                ? `MatchZy: ${gamestateLabel[g.gamestate] ?? g.gamestate}${g.paused ? " · pausado" : ""}`
                : snap
                  ? "Partida ainda não carregada no servidor."
                  : rcon
                    ? "Aguardando a primeira leitura."
                    : "Sem RCON cadastrado: o site não lê o servidor."}
          </span>
          {connect && (mine || canManage) && (
            <span className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              {connect.name} · <code className="text-zinc-300">{connect.address}</code>
              <CopyButton text={connect.command} label="Copiar IP" />
            </span>
          )}
          {snap?.at && <span className="text-xs text-zinc-600">lido às {timeBR.format(new Date(snap.at))}</span>}
        </div>
      </section>

      {/* Times */}
      <section className="grid gap-3 sm:grid-cols-2">
        {(["A", "B"] as const).map((t) => (
          <div key={t} className={`rounded-xl border p-4 ${t === "A" ? "border-sky-700/70 bg-sky-500/5" : "border-amber-700/70 bg-amber-500/5"}`}>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="font-display text-xl font-bold uppercase text-cream">{team[t]}</h2>
              <span className="text-xs font-semibold text-zinc-400">{sideOf(t)}</span>
            </div>
            <ul className="flex flex-col gap-2">
              {d.players
                .filter((p) => p.team === t)
                .map((p) => {
                  const pv = presenceView[presenceOf(p.playerId)];
                  return (
                    <li key={p.playerId} className="flex items-center gap-2.5">
                      <PlayerAvatar nickname={p.nickname} url={p.avatarUrl ?? null} className="size-8 bg-zinc-800 text-sm" />
                      <Link
                        href={`/jogadores/${p.playerId}`}
                        className={`min-w-0 flex-1 truncate ${p.playerId === me.id ? "font-semibold text-amber-400" : "text-zinc-200"} hover:underline`}
                      >
                        {p.nickname}
                        {p.playerId === d.captainId[t] && <span className="ml-1.5 text-xs text-amber-300">capitão</span>}
                      </Link>
                      <span className={`rounded px-1.5 py-0.5 text-[11px] ${pv.cls}`}>{pv.label}</span>
                      {requestedFor.has(p.playerId) ? (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] text-amber-300">complete pedido</span>
                      ) : (
                        canRequest &&
                        realIds.has(p.playerId) &&
                        snap?.clientsKnown &&
                        snap.presence?.[p.playerId]?.state !== "connected" && (
                          <RequestCompleteButton matchId={d.id} playerId={p.playerId} />
                        )
                      )}
                    </li>
                  );
                })}
              {openSubs
                .filter((s) => s.team === t && !d.players.some((p) => p.playerId === s.outPlayerId))
                .map((s) => (
                  <li key={s.id} className="flex items-center gap-2.5 rounded-md border border-dashed border-zinc-700 p-2">
                    <span className="min-w-0 flex-1 truncate text-sm text-zinc-400">
                      Vaga aberta <span className="text-zinc-500">(saiu: {s.outNick})</span>
                    </span>
                    {s.requestedAt ? (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] text-amber-300">aguardando complete</span>
                    ) : canRequest ? (
                      <RequestCompleteButton matchId={d.id} playerId={s.outPlayerId} />
                    ) : (
                      <span className="text-[11px] text-zinc-500">capitão pede o complete</span>
                    )}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </section>

      {/* Linha do tempo */}
      <section className="flex flex-col gap-2">
        <h2 className="section-title text-lg">Eventos da partida</h2>
        {timeline.length === 0 ? (
          <p className="text-sm text-zinc-500">Nada ainda.</p>
        ) : (
          <ol className="flex max-h-96 flex-col gap-1 overflow-y-auto rounded-xl border border-zinc-800 p-3 text-sm">
            {[...timeline].reverse().map((e) => (
              <li key={e.id} className="flex gap-3">
                <time className="w-12 shrink-0 font-mono text-xs text-zinc-500 tabular-nums">{timeBR.format(e.createdAt)}</time>
                <span className={e.kind === "player_disconnected" || e.kind === "server_error" ? "text-red-300" : "text-zinc-300"}>
                  {eventLine(e.kind, e.playerId ? (nick.get(e.playerId) ?? null) : null, e.detail)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {canManage && active && (
        <ServerTools
          lobbyId={d.lobbyId}
          lastEvent={d.serverEventAt ? timeBR.format(d.serverEventAt) : null}
          pendingCommand={pendingCommand}
        />
      )}
    </div>
  );
}
