import { fillLobbyWithTestPlayers } from "@/app/actions/admin";
import { rpAsRating, rpLedger } from "@/lib/rp";
import { PlayerAvatar } from "@/components/player-avatar";
import { SubmitButton } from "@/components/submit-button";
import { and, asc, eq, isNull } from "drizzle-orm";
import Link from "next/link";
import { LobbySteps } from "./steps";
import { SlotsBar, StatusPill } from "@/components/lobby-card";
import { PracticeBadge } from "@/components/practice-badge";
import { notFound, redirect } from "next/navigation";
import {
  cancelLobby,
  joinLobby,
  leaveLobby,
} from "@/app/actions/lobbies";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { dateTimeBR, formatLabel, timeBR } from "@/lib/format";
import { canJoinLobby, rosterIsEditable, splitRoster, STEAM_REQUIRED_MSG, statusLabel } from "@/lib/lobby";
import { checkInFor } from "@/app/actions/discipline";
import { checkinIsOpen } from "@/lib/discipline";
import { checkinBlocker, refreshCheckinIfDue, type AnyDb } from "@/lib/lobby-db";
import { refreshVetoTx } from "@/lib/veto-db";
import { getSettings } from "@/lib/penalties-db";
import { canManageLobby, canPickCaptains, hasRole } from "@/lib/permissions";
import { turnDeadline, type Action, type PlayMap } from "@/lib/veto";
import { Checkin } from "./checkin";
import { MakeTeams } from "./make-teams";
import { KickButton } from "./kick-button";
import { ReportAbandon } from "./report-abandon";
import { LiveRefresh } from "./live-refresh";
import { Teams, type TeamPlayer } from "./teams";
import { Veto } from "./veto";
import { ReleaseBox, ServerTools } from "./server-load";
import { DraftRoom } from "./draft-room";
import { draftRoomView } from "@/lib/draft-room-db";
import { LiveScore } from "./live-score";
import { PlayerHoverCard } from "@/components/player-hover-card";
import { RoleTags } from "@/components/cs-roles";
import { playerCards } from "@/lib/player-card-db";
import type { PlayerCardData } from "@/lib/player-card";
import { TeamspeakCard } from "@/components/teamspeak-card";
import { tsJoinUrl } from "@/lib/teamspeak";
import { tsLinkOf, tsServer, type TsState } from "@/lib/teamspeak-db";
import { Rematch } from "@/components/rematch";
import { rematchState } from "@/lib/rematch-db";
import { Result, type RatedPlayer } from "./result";

export const metadata = { title: "Lobby · RESENHA HUB" };
// "Partida liberada" segue rodando depois da resposta (espera o mapa + 30 s).
export const maxDuration = 180;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function LobbyPage({
  params,
  searchParams,
}: PageProps<"/lobbies/[id]">) {
  const me = await requirePlayer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const db = getDb();
  // Aplica prazos de check-in vencidos antes de mostrar a lista. Só escreve
  // quando há prazo vencido e nunca espera a trava do lobby (RH-BL-1).
  await refreshCheckinIfDue(db as AnyDb, id);
  // Timer do veto: joga pelo capitão cuja vez já venceu.
  await refreshVetoTx(db as AnyDb, id);
  const serverNow = new Date().getTime();

  const [lobby] = await db
    .select({ lobby: schema.lobbies, organizer: schema.players.nickname })
    .from(schema.lobbies)
    .leftJoin(schema.players, eq(schema.players.id, schema.lobbies.createdBy))
    .where(eq(schema.lobbies.id, id))
    .limit(1);
  if (!lobby) notFound();
  const l = lobby.lobby;

  const roster = await db
    .select({
      playerId: schema.lobbyPlayers.playerId,
      waitlist: schema.lobbyPlayers.waitlist,
      joinedAt: schema.lobbyPlayers.joinedAt,
      checkinDueAt: schema.lobbyPlayers.checkinDueAt,
      checkedInAt: schema.lobbyPlayers.checkedInAt,
      nickname: schema.players.nickname,
      avatarUrl: schema.players.avatarUrl,
    })
    .from(schema.lobbyPlayers)
    .innerJoin(
      schema.players,
      eq(schema.players.id, schema.lobbyPlayers.playerId),
    )
    .where(eq(schema.lobbyPlayers.lobbyId, id));
  const { confirmed, waitlist } = splitRoster(roster);

  const mine = roster.find((r) => r.playerId === me.id);
  const editable = rosterIsEditable(l.status);
  // Só o organizador que criou (ou um admin) gerencia este lobby.
  const canManage = canManageLobby(me, l);
  const canCancel =
    canManage &&
    l.status !== "finished" &&
    l.status !== "cancelled";

  // Depois que a partida acaba (ou o lobby é cancelado) o acesso some.
  const matchOver = l.status === "finished" || l.status === "cancelled";

  const [match] = await db
    .select()
    .from(schema.matches)
    .where(eq(schema.matches.lobbyId, id))
    .limit(1);
  const teamPlayers: (TeamPlayer & { isTest: boolean })[] = match
    ? await db
        .select({
          playerId: schema.matchPlayers.playerId,
          nickname: schema.players.nickname,
          team: schema.matchPlayers.team,
          mu: schema.matchPlayers.muBefore,
          sigma: schema.matchPlayers.sigmaBefore,
          isTest: schema.players.isTest,
        })
        .from(schema.matchPlayers)
        .innerJoin(
          schema.players,
          eq(schema.players.id, schema.matchPlayers.playerId),
        )
        .where(eq(schema.matchPlayers.matchId, match.id))
    : [];
  // Partida liberada: a experiência vai para a página da partida. O
  // organizador ainda abre o lobby com ?gerenciar=1 (placar à mão, abandono).
  const manageView = canManage && (await searchParams).gerenciar === "1";
  if (match?.releasedAt && l.status === "live" && !manageView) redirect(`/partidas/${match.id}`);
  // Draft Room: do par ou ímpar até o organizador confirmar os times.
  const drafting = l.status === "balancing" && match?.teamMode === "draft";
  const ledger = drafting ? rpLedger(db as AnyDb) : undefined;
  const room = drafting ? await draftRoomView(db as AnyDb, id, me, ledger) : null;
  const showVeto =
    !!match?.vetoStarts && ["veto", "live", "finished"].includes(l.status);
  // Todos os mapas (tabela pequena); o pool do veto é filtrado mais abaixo.
  const allMaps = showVeto
    ? await db
        .select({ id: schema.maps.id, name: schema.maps.name, inPool: schema.maps.inPool })
        .from(schema.maps)
        .orderBy(asc(schema.maps.name))
    : [];
  const vetoActions: (Action & { actorId: string | null })[] =
    showVeto && match
      ? await db
          .select({
            step: schema.vetoActions.step,
            team: schema.vetoActions.team,
            kind: schema.vetoActions.kind,
            mapId: schema.vetoActions.mapId,
            side: schema.vetoActions.side,
            actorId: schema.vetoActions.actorId,
          })
          .from(schema.vetoActions)
          .where(eq(schema.vetoActions.matchId, match.id))
      : [];
  const played: (PlayMap & { scoreA: number | null; scoreB: number | null })[] =
    showVeto && match
      ? await db
          .select({
            order: schema.matchMaps.order,
            mapId: schema.matchMaps.mapId,
            pickedBy: schema.matchMaps.pickedBy,
            teamAStartSide: schema.matchMaps.teamAStartSide,
            scoreA: schema.matchMaps.scoreA,
            scoreB: schema.matchMaps.scoreB,
          })
          .from(schema.matchMaps)
          .where(eq(schema.matchMaps.matchId, match.id))
          .orderBy(asc(schema.matchMaps.order))
      : [];
  // Veto aberto: só o pool atual. Veto fechado: também os mapas que ele usou,
  // para um veto antigo continuar com nome e banimentos certos se o pool mudar.
  const vetoUsed = new Set([...vetoActions, ...played].map((x) => x.mapId));
  const vetoPool = allMaps
    .filter((m) => m.inPool || (l.status !== "veto" && vetoUsed.has(m.id)))
    .map(({ id, name }) => ({ id, name }));
  const showResult =
    !!match &&
    (l.status === "live" || l.status === "finished") &&
    played.length > 0;
  const rated: RatedPlayer[] =
    showResult && match && l.status === "finished"
      ? await db
          .select({
            playerId: schema.matchPlayers.playerId,
            nickname: schema.players.nickname,
            team: schema.matchPlayers.team,
            muBefore: schema.matchPlayers.muBefore,
            sigmaBefore: schema.matchPlayers.sigmaBefore,
            muAfter: schema.matchPlayers.muAfter,
            sigmaAfter: schema.matchPlayers.sigmaAfter,
            kills: schema.matchPlayers.kills,
            deaths: schema.matchPlayers.deaths,
            assists: schema.matchPlayers.assists,
            adr: schema.matchPlayers.adr,
          })
          .from(schema.matchPlayers)
          .innerJoin(
            schema.players,
            eq(schema.players.id, schema.matchPlayers.playerId),
          )
          .where(eq(schema.matchPlayers.matchId, match.id))
      : [];
  if (rated.length && match && !l.practice) {
    // RP fixo por partida (rp.ts) no lugar do μ/σ.
    const rpMatch = (await rpLedger(db as AnyDb)).byMatch.get(match.id);
    for (const r of rated) {
      const e = rpMatch?.get(r.playerId);
      if (e) Object.assign(r, { rpBefore: rpAsRating(e.before), rpAfter: rpAsRating(e.after) });
    }
  }
  // Card de stats + funções de todo mundo do lobby numa leitura agrupada só
  // (o hover não consulta nada). Mesmas regras do perfil e do ranking.
  const cards: Record<string, PlayerCardData> = Object.fromEntries(
    await playerCards(db as AnyDb, [...roster.map((r) => r.playerId), ...teamPlayers.map((t) => t.playerId)], ledger),
  );
  const nickOf = (pid: string | null | undefined) =>
    teamPlayers.find((t) => t.playerId === pid)?.nickname;
  const teamName = {
    A: nickOf(match?.captainA) ?? "A",
    B: nickOf(match?.captainB) ?? "B",
  };
  const myTeam =
    match?.captainA === me.id
      ? ("A" as const)
      : match?.captainB === me.id
        ? ("B" as const)
        : null;

  const inCheckin =
    l.status === "full" && confirmed.length === l.maxPlayers && !match;
  const settings = inCheckin ? await getSettings(db as AnyDb) : null;
  const checkinOpen =
    !!settings && checkinIsOpen(new Date(), l.scheduledAt, settings);
  // Outra partida rolando: o check-in deste lobby espera (ninguém perde ponto).
  const pausedBy = checkinOpen ? await checkinBlocker(db as AnyDb, l) : null;
  const allCheckedIn = confirmed.every((c) => c.checkedInAt);
  // Capitães e "Montar times": só quem abriu o lobby (pedido do Gui, 14/12).
  const pickCaptains = canPickCaptains(me, l);
  const canMakeTeams = pickCaptains && inCheckin && allCheckedIn;
  const showAbandon =
    canManage && !l.practice && !!match && (l.status === "live" || l.status === "finished");
  const abandonReported = showAbandon
    ? (
        await db
          .select({ playerId: schema.penalties.playerId })
          .from(schema.penalties)
          .where(
            and(
              eq(schema.penalties.lobbyId, id),
              eq(schema.penalties.reason, "abandon"),
              isNull(schema.penalties.revokedAt),
            ),
          )
      ).map((r) => r.playerId)
    : [];

  const rematch =
    l.status === "finished" ? await rematchState(db as AnyDb, id) : null;

  const ts = await tsServer(db as AnyDb);
  const needsTs = !!ts && !!mine && editable && !(await tsLinkOf(db as AnyDb, me.id));

  const slots = Array.from(
    { length: l.maxPlayers },
    (_, i) => confirmed.at(i) ?? null,
  );

  return (
    <div className="flex flex-col gap-6">
      <LiveRefresh lobbyId={id} matchId={match?.id} />
      <section className="surface relative overflow-hidden p-4 sm:p-5">
        <span aria-hidden className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-amber-500 to-transparent" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {l.status !== "finished" && l.status !== "cancelled" ? (
                <StatusPill status={l.status} />
              ) : (
                <span className="eyebrow text-zinc-400">{statusLabel[l.status]}</span>
              )}
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-display text-xs font-bold tracking-wider text-zinc-200">
                {formatLabel[l.format]}
              </span>
            </div>
            <h1 className="mt-1 flex flex-wrap items-center gap-3 text-3xl font-bold sm:text-4xl">
              {l.scheduledAt ? dateTimeBR.format(l.scheduledAt) : "Lobby agora"}
              {l.practice && <PracticeBadge className="text-sm" />}
            </h1>
            <p className="text-sm text-zinc-500">
              organizado por {lobby.organizer ?? "—"}
            </p>
            {l.practice && (
              <p className="text-sm text-zinc-500">
                Treino: não mexe em RP, ranking, temporada, conquistas nem punições.
              </p>
            )}
          </div>
          <span className="shrink-0 text-right">
            <span className="block font-display text-4xl leading-none font-bold tabular-nums text-cream">
              {confirmed.length}
              <span className="text-xl text-zinc-500">/{l.maxPlayers}</span>
            </span>
            <span className="eyebrow text-zinc-500">jogadores</span>
          </span>
        </div>
        <div className="mt-4">
          <SlotsBar filled={confirmed.length} max={l.maxPlayers} />
        </div>
        {l.status !== "cancelled" && <LobbySteps status={l.status} />}
      </section>

      {rematch && (
        <Rematch
          lobbyId={id}
          nextLobbyId={rematch.nextLobbyId}
          canStart={rematch.canStart && hasRole(me.role, "organizer")}
        />
      )}

      {editable && (
        <div className="flex flex-wrap gap-3">
          {mine ? (
            <form action={leaveLobby}>
              <input type="hidden" name="id" value={id} />
              <SubmitButton pending="Saindo…" className="rounded-md border border-zinc-700 px-4 py-2 btn hover:border-red-500 hover:text-red-300">
                {mine.waitlist ? "Sair da fila" : "Sair do lobby"}
              </SubmitButton>
            </form>
          ) : !canJoinLobby(me) ? (
            <div
              role="alert"
              className="flex w-full flex-col gap-3 rounded-md border border-red-800 bg-red-950/50 px-4 py-3 sm:flex-row sm:items-center"
            >
              <p className="flex-1 text-sm text-red-300">
                <strong className="block text-red-200">Falta o SteamID64 no seu perfil</strong>
                {STEAM_REQUIRED_MSG}
              </p>
              <Link
                href="/bem-vindo"
                className="self-start rounded-md bg-amber-500 px-4 py-2 text-center font-semibold text-zinc-950 btn hover:bg-amber-400 sm:self-auto"
              >
                Colocar meu SteamID
              </Link>
            </div>
          ) : (
            <form action={joinLobby}>
              <input type="hidden" name="id" value={id} />
              <SubmitButton pending="Entrando…" className="rounded-md bg-amber-500 px-4 py-2 btn btn-glow text-zinc-950 hover:bg-amber-400">
                {confirmed.length >= l.maxPlayers
                  ? "Entrar na fila de espera"
                  : "Entrar no lobby"}
              </SubmitButton>
            </form>
          )}
          {mine?.waitlist && (
            <p className="self-center text-sm text-zinc-400">
              Você é o {waitlist.findIndex((w) => w.playerId === me.id) + 1}º da
              fila. Se alguém sair, você sobe sozinho.
            </p>
          )}
        </div>
      )}

      {mine && !me.steamId64 && editable && (
        <p
          role="alert"
          className="rounded-md border border-red-800 bg-red-950/50 px-3 py-2 text-sm text-red-300"
        >
          Falta o SteamID64 no seu perfil: sem ele o servidor não te deixa
          entrar.{" "}
          <Link href="/bem-vindo" className="font-semibold underline">
            Preencher agora
          </Link>
        </p>
      )}
      {needsTs && (
        <p className="rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-300">
          <Link href="/perfil#teamspeak" className="font-semibold text-amber-400 underline">
            Ligue seu TS
          </Link>{" "}
          e o site te leva sozinho para o canal do seu time quando a partida começar.
        </p>
      )}
      {mine && !mine.waitlist && !l.serverId && !matchOver && (
        <p className="text-sm text-zinc-500">
          O organizador ainda não definiu o servidor deste lobby.
        </p>
      )}

      {editable &&
        hasRole(me.role, "admin") &&
        confirmed.length < l.maxPlayers && (
          <form
            action={fillLobbyWithTestPlayers}
            className="flex flex-col gap-2 rounded-xl border border-dashed border-zinc-700 px-4 py-3 sm:flex-row sm:items-center sm:gap-3"
          >
            <input type="hidden" name="id" value={id} />
            <p className="flex-1 text-xs text-zinc-500">
              Só para testar: completa as vagas com jogadores fictícios. Apague
              depois em Jogadores.
            </p>
            <SubmitButton pending="Criando…" className="min-h-10 self-start text-sm font-semibold text-zinc-300 hover:text-amber-400 sm:self-auto">
              Completar com jogadores de teste
            </SubmitButton>
          </form>
        )}

      {inCheckin && settings && (
        <Checkin
          lobbyId={id}
          meId={me.id}
          players={confirmed}
          canManage={canManage}
          opensAt={
            checkinOpen || !l.scheduledAt
              ? null
              : new Date(
                  l.scheduledAt.getTime() -
                    settings.checkinLeadMinutes * 60_000,
                )
          }
          windowMinutes={settings.checkinWindowMinutes}
          serverNow={serverNow}
          pausedBy={pausedBy?.id ?? null}
          rematch={!!l.rematchOf}
        />
      )}

      {canMakeTeams && (
        <MakeTeams
          lobbyId={id}
          meId={me.id}
          players={confirmed.map((p) => ({ playerId: p.playerId, nickname: p.nickname, roles: cards[p.playerId]?.roles }))}
        />
      )}
      {canManage && !pickCaptains && inCheckin && allCheckedIn && (
        <p className="rounded-xl border border-zinc-800 p-4 text-sm text-zinc-400">
          Check-in completo. Só quem abriu o lobby escolhe os capitães e monta
          os times.
        </p>
      )}

      {ts && match && (l.status === "veto" || l.status === "live") && (
        <TeamspeakCard
          lobbyId={id}
          state={match.tsState as TsState | null}
          players={teamPlayers.filter((p) => !p.isTest)}
          meId={me.id}
          canManage={canManage}
          joinUrl={tsJoinUrl(ts, me.nickname)}
        />
      )}

      {l.status === "live" && match?.liveMap != null && (
        <LiveScore
          mapOrder={match.liveMap}
          mapCount={played.length}
          mapName={
            vetoPool.find(
              (x) => x.id === played.find((m) => m.order === match.liveMap)?.mapId,
            )?.name ?? "?"
          }
          round={match.liveRound}
          scoreA={match.liveScoreA ?? 0}
          scoreB={match.liveScoreB ?? 0}
          teamName={teamName}
        />
      )}

      {canManage && l.status === "live" && match && !match.releasedAt && (
        <ReleaseBox lobbyId={id} />
      )}
      {canManage && l.status === "live" && match?.releasedAt && (
        <>
          <Link
            href={`/partidas/${match.id}`}
            className="self-start rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            Voltar para a página da partida →
          </Link>
          <ServerTools
            lobbyId={id}
            lastEvent={match.serverEventAt ? timeBR.format(match.serverEventAt) : null}
          />
        </>
      )}
      {l.status === "live" && match && !match.releasedAt && !canManage && mine && !mine.waitlist && (
        <p className="rounded-xl border border-zinc-800 p-4 text-sm text-zinc-400">
          Times e mapa definidos. Assim que o organizador liberar, esta página vira a página da partida com o botão
          para entrar no servidor.
        </p>
      )}

      {showResult && match && (
        <Result
          lobbyId={id}
          format={match.format}
          maps={played.map((m) => ({
            order: m.order,
            name: vetoPool.find((x) => x.id === m.mapId)?.name ?? "?",
            scoreA: m.scoreA,
            scoreB: m.scoreB,
          }))}
          teamName={teamName}
          canEdit={canManage && l.status === "live"}
          finished={l.status === "finished"}
          practice={l.practice}
          winner={match.winner}
          players={rated}
          meId={me.id}
        />
      )}
      {l.status === "finished" && match?.finishedAt && (
        <Link
          href={`/partidas/${match.id}`}
          className="self-start rounded-md border border-amber-500/60 px-4 py-2 text-sm font-semibold text-amber-400 hover:bg-amber-500/10"
        >
          Ver página da partida (placar completo e stats) →
        </Link>
      )}

      {showAbandon && (
        <ReportAbandon
          lobbyId={id}
          meId={me.id}
          players={teamPlayers}
          reported={abandonReported}
        />
      )}

      {showVeto && match?.vetoStarts && (
        <Veto
          lobbyId={id}
          format={match.format}
          starts={match.vetoStarts}
          pool={vetoPool}
          actions={vetoActions}
          teamName={teamName}
          myTeam={myTeam}
          canOverride={canManage}
          open={l.status === "veto"}
          played={played}
          turnSeconds={match.vetoTurnSeconds}
          deadline={
            l.status === "veto"
              ? (turnDeadline(
                  match.vetoTurnStartedAt,
                  match.vetoTurnSeconds,
                  vetoActions.length,
                )?.toISOString() ?? null)
              : null
          }
          serverNow={serverNow}
        />
      )}

      {room && match && (
        <DraftRoom
          // Draft refeito é outra partida: nada da tela anterior sobra.
          key={match.id}
          lobbyId={id}
          meId={me.id}
          // As sugestões ainda não têm lugar na tela, então não vão para o navegador.
          room={{ ...room, suggestions: null }}
          cards={cards}
          vetoStarts={match.vetoStarts}
        />
      )}
      {match && !room && (
        <Teams
          lobbyId={id}
          meId={me.id}
          players={teamPlayers}
          captainA={match.captainA}
          captainB={match.captainB}
          predictedWinA={match.predictedWinA}
          vetoStarts={match.vetoStarts}
          editing={canManage && l.status === "balancing"}
          canPickCaptains={pickCaptains}
          draft={match.teamMode === "draft"}
          cards={cards}
        />
      )}

      {!match && (
        <section>
          <h2 className="section-title mb-3 text-lg">Jogadores</h2>
          <ol className="grid gap-2 sm:grid-cols-2">
            {slots.map((p, i) => (
              <li
                key={p?.playerId ?? `vaga-${i}`}
                className={`flex min-h-12 items-center gap-3 rounded-lg border px-2.5 py-1.5 ${
                  p
                    ? p.playerId === me.id
                      ? "border-amber-500/50 bg-amber-500/10"
                      : "border-zinc-800 bg-zinc-900"
                    : "border-dashed border-zinc-800 text-zinc-600"
                }`}
              >
                {p ? (
                  <PlayerAvatar nickname={p.nickname} url={p.avatarUrl} className="size-8 bg-zinc-800 text-sm text-cream ring-1 ring-amber-500/40" />
                ) : (
                  <span
                    aria-hidden
                    className="flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-zinc-700 font-display text-sm font-bold text-zinc-600"
                  >
                    {i + 1}
                  </span>
                )}
                {p ? (
                  <PlayerHoverCard card={cards[p.playerId]} className="flex-1">
                    <span className={`block truncate ${p.playerId === me.id ? "font-semibold text-amber-400" : ""}`}>
                      {p.nickname}
                    </span>
                    <RoleTags roles={cards[p.playerId]?.roles ?? { main: null, alt: null }} className="max-w-full" />
                  </PlayerHoverCard>
                ) : (
                  <span className="flex-1">Vaga livre</span>
                )}
                {p && inCheckin && checkinOpen && (
                  <span
                    className={`text-xs ${p.checkedInAt ? "text-emerald-400" : "text-zinc-500"}`}
                  >
                    {p.checkedInAt ? "✔ pronto" : "aguardando"}
                  </span>
                )}
                {p &&
                  canManage &&
                  inCheckin &&
                  checkinOpen &&
                  !p.checkedInAt &&
                  p.playerId !== me.id && (
                    <form action={checkInFor}>
                      <input type="hidden" name="id" value={id} />
                      <input type="hidden" name="playerId" value={p.playerId} />
                      <button
                        className="text-xs text-zinc-400 hover:text-emerald-300"
                        aria-label={`Confirmar presença de ${p.nickname}`}
                      >
                        confirmar
                      </button>
                    </form>
                  )}
                {p && canManage && editable && p.playerId !== me.id && (
                  <KickButton lobbyId={id} playerId={p.playerId} nickname={p.nickname} where="lobby" />
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {waitlist.length > 0 && (
        <section>
          <h2 className="section-title mb-3 text-lg">Fila de espera</h2>
          <ol className="flex flex-col gap-2">
            {waitlist.map((p, i) => (
              <li
                key={p.playerId}
                className="flex items-center gap-3 rounded-lg border border-zinc-800 px-3 py-2 text-zinc-300"
              >
                <span className="w-5 text-right text-xs text-zinc-500">
                  {i + 1}º
                </span>
                <PlayerHoverCard card={cards[p.playerId]} className="flex-1">
                  <span className="block truncate">{p.nickname}</span>
                  <RoleTags roles={cards[p.playerId]?.roles ?? { main: null, alt: null }} />
                </PlayerHoverCard>
                {canManage && editable && (
                  <KickButton lobbyId={id} playerId={p.playerId} nickname={p.nickname} where="fila" />
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {canCancel && (
        <form action={cancelLobby} className="border-t border-zinc-800 pt-4">
          <input type="hidden" name="id" value={id} />
          <button className="min-h-10 text-sm text-zinc-400 hover:text-red-400">
            Cancelar este lobby
          </button>
        </form>
      )}
    </div>
  );
}
