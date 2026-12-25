import Link from "next/link";
import { mapImage } from "@/components/map-art";
import { TeamspeakCard } from "@/components/teamspeak-card";
import type { TsState } from "@/lib/teamspeak-db";
import { PlayerAvatar } from "@/components/player-avatar";
import { Icon } from "@/components/icons";
import { PracticeTag } from "@/components/lobby-card";
import { Alert, Badge } from "@/components/ui";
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
  connected: { label: "conectado", cls: "text-ok" },
  waiting: { label: "aguardando conexão", cls: "text-zinc-300" },
  disconnected: { label: "desconectado", cls: "text-ruim" },
  unknown: { label: "sem dado do servidor", cls: "text-zinc-400" },
  test: { label: "jogador de teste", cls: "text-zinc-400" },
};

const phaseTone = (p: MatchPhase) =>
  p === "live" || p === "going_live" || p === "pending_result" ? "ouro" : p === "paused" ? "neutro" : "azul";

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
  const score: Record<Team, number> = {
    A: g?.team1?.score ?? d.live.a ?? 0,
    B: g?.team2?.score ?? d.live.b ?? 0,
  };
  // O time de quem vê vem primeiro, em dourado; quem não joga vê a ordem A x B, sem destaque.
  const order: [Team, Team] = mine?.team === "B" ? ["B", "A"] : ["A", "B"];
  const teamTone = (t: Team) => (t === mine?.team ? "text-amber-300" : "text-zinc-100");
  const sideText = (t: Team) => (
    <span className={`min-w-0 ${t === order[0] ? "text-right" : "text-left"}`}>
      <span className={`block font-display text-base leading-tight font-bold wrap-break-word uppercase min-[22.5rem]:text-xl sm:text-titulo ${teamTone(t)}`}>
        {team[t]}
      </span>
      <span className="mt-1 block text-meta text-zinc-300 sm:text-sm">
        {mine && (t === mine.team ? "Seu time, " : "Adversário, ")}
        {sideOf(t)}
      </span>
    </span>
  );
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
    <div className="flex flex-col gap-6">
      <LiveRefresh lobbyId={d.lobbyId} matchId={d.id} />
      <ServerPoller matchId={d.id} active={rcon && active && phase !== "pending_result"} />

      {/* Placar e status */}
      <section className="relative overflow-hidden rounded-cartao border border-zinc-700 bg-zinc-950">
        {heroImg && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={heroImg} alt="" aria-hidden className="absolute inset-0 size-full object-cover opacity-50" />
        )}
        <span aria-hidden className="absolute inset-0 bg-linear-to-b from-zinc-950/60 to-zinc-950" />
        <div className="relative flex flex-col items-center gap-4 px-4 py-5 text-center sm:p-6">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="rounded-controle bg-zinc-950" aria-live="polite">
              <Badge tone={phaseTone(phase)}>
                {(phase === "live" || phase === "going_live") && (
                  <span aria-hidden className="mr-2 inline-block size-2 animate-pulse rounded-full bg-current align-middle motion-reduce:animate-none" />
                )}
                {phaseLabel[phase]}
              </Badge>
            </span>
            <Badge>{formatLabel[d.format]}</Badge>
            {d.practice && <PracticeTag />}
          </div>
          <p className="text-sm text-zinc-100">
            {[
              ...d.maps.map((m) => m.name),
              d.maps.length > 1 && d.live.map && `mapa ${d.live.map} de ${d.maps.length}`,
              d.live.round && `round ${d.live.round}`,
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
          <div className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-6">
            {sideText(order[0])}
            <p className="font-display text-4xl leading-none font-bold whitespace-nowrap text-zinc-100 tabular-nums sm:text-heroi">
              <span key={`a${score[order[0]]}`} className={`chega inline-block ${mine && wentLive ? "text-amber-300" : ""}`}>{wentLive ? score[order[0]] : "–"}</span>
              <span className="mx-[0.2em] text-zinc-400">:</span>
              <span key={`b${score[order[1]]}`} className="chega inline-block">{wentLive ? score[order[1]] : "–"}</span>
            </p>
            {sideText(order[1])}
          </div>
          {!wentLive && <p className="text-sm text-zinc-300">O placar aparece quando o servidor confirmar o início.</p>}
          <p className="text-meta text-zinc-300">
            {[
              `Partida #${d.serverMatchId}`,
              d.organizer && `por ${d.organizer}`,
              d.releasedAt && `liberada às ${timeBR.format(d.releasedAt)}`,
              startedEvent && `começou às ${timeBR.format(startedEvent.createdAt)}`,
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
        </div>
      </section>

      {otherMatchLoaded && (
        <Alert kind="error">
          O servidor está com outra partida carregada (#{snap?.get5?.matchId}). Nessa situação ele expulsa quem não está
          nela. {canManage ? "Use Reenviar ao servidor nas ferramentas abaixo." : "Avise o organizador."}
        </Alert>
      )}

      {fillable.length > 0 && (
        <section className="painel flex flex-col gap-4 border-amber-500/60 p-4 sm:flex-row sm:items-center sm:p-6">
          <div className="min-w-0 flex-1">
            <h2 className="section-title text-xl">Falta jogador: bora completar?</h2>
            <p className="mt-1 text-sm text-zinc-300">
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
      <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="painel flex flex-col gap-2 p-4">
          <h2 className="font-display text-lg leading-tight font-bold text-zinc-100 uppercase">Conexão</h2>
          {snap?.clientsKnown ? (
            <>
              <span className="font-display text-3xl leading-none font-bold text-zinc-100 tabular-nums">
                {counts.connected}/{real.length}
              </span>
              <span className="text-sm text-zinc-300">
                conectados, {counts.waiting} aguardando, {counts.disconnected} desconectado{counts.disconnected === 1 ? "" : "s"}
                {snap.bots > 0 && `, ${snap.bots} bot${snap.bots > 1 ? "s" : ""} (não contam)`}
              </span>
            </>
          ) : (
            <span className="text-sm text-zinc-300">
              {!rcon
                ? "Sem RCON cadastrado: o site não consegue ver quem entrou."
                : snap
                  ? "O servidor não informou quem está conectado."
                  : "Lendo o servidor…"}
            </span>
          )}
        </div>
        <div className="painel flex flex-col gap-2 p-4">
          <h2 className="font-display text-lg leading-tight font-bold text-zinc-100 uppercase">Prontidão</h2>
          <span className="text-sm text-zinc-300">
            {wentLive
              ? "Partida começou."
              : times
                ? `Aquecimento até ${timeBR.format(times.startAt)}. Aí a partida começa sozinha, ou antes, se todos digitarem .ready.`
                : "Quando todos estiverem no servidor, digitem .ready no chat."}
          </span>
          {times && (
            <span className="text-meta text-zinc-400">
              Quem não entrar até {timeBR.format(times.startAt)} perde {d.practice ? "nada (treino)" : `${COMMITMENT.noShow} pontos de comprometimento`}. Quem
              não entrar até {timeBR.format(times.kickAt)} sai da partida e a vaga abre para complete.
            </span>
          )}
          {active && (
            <span className="text-meta text-zinc-400">
              Faltou alguém? O capitão digita .complete no chat do jogo: abre a vaga no site e pausa até o substituto
              entrar. Para seguir sem ele, os dois times digitam .unpause.
            </span>
          )}
        </div>
        <div className="painel flex flex-col gap-2 p-4">
          <h2 className="font-display text-lg leading-tight font-bold text-zinc-100 uppercase">Servidor</h2>
          <span className="text-sm text-zinc-300">
            {snap?.error
              ? snap.refused
                ? "Senha RCON recusada: o site parou de consultar."
                : `Sem resposta (${snap.error.slice(0, 60)})`
              : g
                ? `MatchZy: ${gamestateLabel[g.gamestate] ?? g.gamestate}${g.paused ? ", pausado" : ""}`
                : snap
                  ? "Partida ainda não carregada no servidor."
                  : rcon
                    ? "Aguardando a primeira leitura."
                    : "Sem RCON cadastrado: o site não lê o servidor."}
          </span>
          {connect && (mine || canManage) && (
            <span className="flex flex-wrap items-center gap-2 text-sm text-zinc-300">
              <span className="min-w-0 wrap-anywhere">
                {connect.name}, <code className="text-zinc-100">{connect.address}</code>
              </span>
              <CopyButton text={connect.command} label="Copiar IP" />
            </span>
          )}
          {snap?.at && <span className="text-meta text-zinc-400">lido às {timeBR.format(new Date(snap.at))}</span>}
        </div>
      </section>

      {/* Times */}
      <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {order.map((t) => (
          <div key={t} className={`painel p-4 ${t === mine?.team ? "border-amber-700" : ""}`}>
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h2 className={`min-w-0 font-display text-xl leading-tight font-bold wrap-break-word uppercase ${teamTone(t)}`}>{team[t]}</h2>
              <span className="shrink-0 text-sm text-zinc-300">{sideOf(t)}</span>
            </div>
            <ul className="divide-y divide-zinc-800">
              {d.players
                .filter((p) => p.team === t)
                .map((p) => {
                  const pv = presenceView[presenceOf(p.playerId)];
                  return (
                    <li key={p.playerId} className="flex min-h-14 items-center gap-3 py-1.5">
                      <PlayerAvatar nickname={p.nickname} url={p.avatarUrl ?? null} className="size-9 bg-zinc-800 text-sm" />
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/jogadores/${p.playerId}`}
                          className={`relative flex min-h-6 items-center gap-2 text-base font-medium after:absolute after:-top-1 after:-bottom-5 after:w-full hover:underline ${p.playerId === me.id ? "text-amber-300" : "text-zinc-100"}`}
                        >
                          <span className="truncate">{p.nickname}</span>
                          {p.playerId === d.captainId[t] && <span className="shrink-0 text-meta font-normal text-zinc-300">capitão</span>}
                        </Link>
                        <span className={`flex items-center gap-1.5 text-meta ${pv.cls}`}>
                          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
                          {pv.label}
                        </span>
                      </div>
                      {requestedFor.has(p.playerId) ? (
                        <Badge tone="ouro">complete pedido</Badge>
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
                  <li key={s.id} className="flex min-h-14 items-center gap-3 py-1.5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-dashed border-linha-campo text-zinc-300">
                      <Icon name="mais" className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-base text-zinc-100">Vaga aberta</span>
                      <span className="block truncate text-meta text-zinc-400">saiu: {s.outNick}</span>
                    </span>
                    {s.requestedAt ? (
                      <Badge tone="ouro">aguardando complete</Badge>
                    ) : canRequest ? (
                      <RequestCompleteButton matchId={d.id} playerId={s.outPlayerId} />
                    ) : (
                      <span className="text-right text-meta text-zinc-400">capitão pede o complete</span>
                    )}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </section>

      {/* Linha do tempo */}
      <section className="flex flex-col gap-3">
        <h2 className="section-title text-xl">Eventos da partida</h2>
        {timeline.length === 0 ? (
          <p className="text-sm text-zinc-300">Nada ainda.</p>
        ) : (
          <ol className="painel flex max-h-96 flex-col gap-2 overflow-y-auto p-4 text-sm">
            {[...timeline].reverse().map((e) => (
              <li key={e.id} className="flex gap-3">
                <time className="w-12 shrink-0 text-zinc-400 tabular-nums">{timeBR.format(e.createdAt)}</time>
                <span className={`min-w-0 wrap-anywhere ${e.kind === "player_disconnected" || e.kind === "server_error" ? "text-ruim" : "text-zinc-100"}`}>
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
