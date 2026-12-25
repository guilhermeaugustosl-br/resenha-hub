import { fillLobbyWithTestPlayers } from "@/app/actions/admin";
import { rpAsRating, rpLedger } from "@/lib/rp";
import { PlayerAvatar } from "@/components/player-avatar";
import { SubmitButton } from "@/components/submit-button";
import { and, asc, eq, isNull } from "drizzle-orm";
import Link from "next/link";
import { LobbySteps } from "./steps";
import { MapPhoto, PracticeTag, SlotsBar, StatusPill } from "@/components/lobby-card";
import { Alert, Badge, ButtonLink, buttonClass, Panel } from "@/components/ui";
import { notFound, redirect } from "next/navigation";
import {
  cancelLobby,
  joinLobby,
  leaveLobby,
} from "@/app/actions/lobbies";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { dateTimeBR, formatLabel, timeBR } from "@/lib/format";
import { canJoinLobby, rosterIsEditable, splitRoster, STEAM_REQUIRED_MSG } from "@/lib/lobby";
import { checkInFor } from "@/app/actions/discipline";
import { checkinIsOpen } from "@/lib/discipline";
import { checkinBlocker, refreshCheckinIfDue, type AnyDb } from "@/lib/lobby-db";
import { refreshVetoTx } from "@/lib/veto-db";
import { getSettings } from "@/lib/penalties-db";
import { canManageLobby, canPickCaptains, hasRole } from "@/lib/permissions";
import { turnDeadline, turnId, type Action, type PlayMap } from "@/lib/veto";
import { Checkin } from "./checkin";
import { MakeTeams } from "./make-teams";
import { ConfirmButton } from "./confirm-button";
import { KickButton } from "./kick-button";
import { ReportAbandon } from "./report-abandon";
import { FundoMapas } from "../fundo-mapas";
import { cenarioDaVez } from "../fundos";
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

  // Draft e veto têm relógio e escolha de mapa: o fundo fica parado, para não distrair nem confundir.
  const escolhendo = drafting || l.status === "veto";

  // Lobby cancelado não tem vaga para oferecer: mostra só quem estava nele.
  const cancelled = l.status === "cancelled";
  const slots = cancelled ? confirmed : Array.from({ length: l.maxPlayers }, (_, i) => confirmed.at(i) ?? null);

  return (
    <div className={`ambiente flex flex-col gap-6 ${escolhendo ? "" : "ambiente-mapas"}`}>
      {!escolhendo && <FundoMapas inicio={cenarioDaVez()} />}
      <LiveRefresh lobbyId={id} matchId={match?.id} />
      <Panel destaque className="overflow-hidden">
        <MapPhoto />
        <div className="relative">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={l.status} />
                <Badge>{formatLabel[l.format]}</Badge>
                {l.practice && <PracticeTag />}
              </div>
              <h1 className="mt-3 text-3xl leading-tight font-bold sm:text-titulo">
                {l.scheduledAt ? dateTimeBR.format(l.scheduledAt) : "Lobby agora"}
              </h1>
              <p className="mt-1 text-sm text-zinc-300">organizado por {lobby.organizer ?? "—"}</p>
              {l.practice && (
                <p className="text-sm text-zinc-300">
                  Treino: não mexe em RP, ranking, temporada, conquistas nem punições.
                </p>
              )}
            </div>
            <p className="shrink-0 rounded-controle bg-zinc-950/75 px-3 py-2 text-right">
              <span className="block font-display text-[1.75rem] leading-none font-bold tabular-nums text-cream">
                {confirmed.length}/{l.maxPlayers}
              </span>
              <span className="text-sm text-zinc-300">jogadores</span>
            </p>
          </div>
          <div className="mt-5">
            <SlotsBar filled={confirmed.length} max={l.maxPlayers} />
          </div>
          {l.status !== "cancelled" && <LobbySteps status={l.status} />}
        </div>
      </Panel>

      {cancelled && (
        <Panel className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <div className="flex-1">
            <h2 className="text-xl font-bold">Este lobby foi cancelado</h2>
            <p className="mt-1 text-sm text-zinc-300">Nada dele conta para RP nem ranking.</p>
          </div>
          <ButtonLink href="/lobbies">Ver outros lobbies</ButtonLink>
        </Panel>
      )}

      {rematch && (
        <Rematch
          lobbyId={id}
          nextLobbyId={rematch.nextLobbyId}
          canStart={rematch.canStart && hasRole(me.role, "organizer")}
        />
      )}

      {editable && !mine && !canJoinLobby(me) && (
        <Alert kind="error">
          <strong className="block">Falta o SteamID64 no seu perfil</strong>
          {STEAM_REQUIRED_MSG}
          <ButtonLink href="/bem-vindo" className="mt-3 flex w-fit">
            Colocar meu SteamID
          </ButtonLink>
        </Alert>
      )}
      {mine && !me.steamId64 && editable && (
        <Alert kind="error">
          Falta o SteamID64 no seu perfil: sem ele o servidor não te deixa entrar.{" "}
          <Link href="/bem-vindo" className="font-semibold underline">
            Preencher agora
          </Link>
        </Alert>
      )}
      {mine?.waitlist && editable && (
        <Alert kind="info">
          Você é o {waitlist.findIndex((w) => w.playerId === me.id) + 1}º da fila. Se alguém sair, você sobe sozinho.
        </Alert>
      )}
      {needsTs && (
        <Alert kind="info">
          <Link href="/perfil#teamspeak" className="font-semibold text-amber-300 underline">
            Ligue seu TS
          </Link>{" "}
          e o site te leva sozinho para o canal do seu time quando a partida começar.
        </Alert>
      )}
      {mine && !mine.waitlist && !l.serverId && !matchOver && (
        <Alert kind="info">O organizador ainda não definiu o servidor deste lobby.</Alert>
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
        <p className="painel p-4 text-sm text-zinc-300">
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
            className={`${buttonClass("confirmar")} self-start`}
          >
            Voltar para a página da partida
          </Link>
          <ServerTools
            lobbyId={id}
            lastEvent={match.serverEventAt ? timeBR.format(match.serverEventAt) : null}
          />
        </>
      )}
      {l.status === "live" && match && !match.releasedAt && !canManage && mine && !mine.waitlist && (
        <p className="painel p-4 text-sm text-zinc-300">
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
          className={`${buttonClass("secundario")} self-start`}
        >
          Ver página da partida (placar completo e stats)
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
          turn={turnId(match.vetoTurnStartedAt)}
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
          matchId={match.id}
          meId={me.id}
          room={room}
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

      {!match && slots.length > 0 && (
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="section-title text-xl">Jogadores</h2>
            {editable && mine && (
              <form action={leaveLobby}>
                <input type="hidden" name="id" value={id} />
                <SubmitButton pending="Saindo…" className={buttonClass("secundario")}>
                  {mine.waitlist ? "Sair da fila" : "Sair do lobby"}
                </SubmitButton>
              </form>
            )}
            {editable && !mine && canJoinLobby(me) && (
              <form action={joinLobby}>
                <input type="hidden" name="id" value={id} />
                <SubmitButton pending="Entrando…" className={buttonClass("principal")}>
                  {confirmed.length >= l.maxPlayers ? "Entrar na fila de espera" : "Entrar no lobby"}
                </SubmitButton>
              </form>
            )}
          </div>
          <ol className="painel grid sm:grid-cols-2">
            {slots.map((p, i) => (
              <li
                key={p?.playerId ?? `vaga-${i}`}
                className={`flex min-h-16 min-w-0 items-center gap-3 border-b border-zinc-700/50 py-2 pr-2 pl-4 first:rounded-t-[0.9375rem] last:rounded-b-[0.9375rem] last:border-b-0 sm:first:rounded-tr-none sm:last:rounded-bl-none sm:last:odd:rounded-br-none sm:last:odd:rounded-bl-[0.9375rem] sm:odd:border-r sm:nth-2:rounded-tr-[0.9375rem] sm:nth-last-2:rounded-bl-[0.9375rem] sm:nth-last-2:border-b-0 ${
                  p?.playerId === me.id ? "bg-amber-500/10 pr-4" : ""
                }`}
              >
                {p ? (
                  <PlayerAvatar
                    nickname={p.nickname}
                    url={p.avatarUrl}
                    className="size-8 bg-superficie-alta text-sm text-cream ring-1 ring-linha-campo"
                  />
                ) : (
                  <span aria-hidden className="size-8 shrink-0 rounded-full border border-dashed border-linha-campo" />
                )}
                {p ? (
                  <PlayerHoverCard card={cards[p.playerId]} className="flex-1">
                    <span className={`block truncate ${p.playerId === me.id ? "font-semibold text-amber-300" : "font-medium"}`}>
                      {p.nickname}
                    </span>
                    <RoleTags roles={cards[p.playerId]?.roles ?? { main: null, alt: null }} className="max-w-full" />
                  </PlayerHoverCard>
                ) : (
                  <span className="flex-1 text-zinc-400">Vaga livre</span>
                )}
                {p && inCheckin && checkinOpen && (p.checkedInAt || !canManage || p.playerId === me.id) && (
                  <span key={String(!!p.checkedInAt)} className={`text-meta ${p.checkedInAt ? "chega text-ok" : "text-zinc-300"}`}>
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
                      <SubmitButton
                        className="min-h-11 px-1 text-sm font-medium text-ok hover:underline"
                        aria-label={`Confirmar presença de ${p.nickname}`}
                      >
                        Confirmar
                      </SubmitButton>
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
          <h2 className="section-title mb-3 text-xl">Fila de espera</h2>
          <ol className="painel divide-y divide-zinc-700/50">
            {waitlist.map((p, i) => (
              <li
                key={p.playerId}
                className="flex min-h-14 items-center gap-3 py-2 pr-2 pl-4"
              >
                <span className="w-5 text-right text-sm text-zinc-300">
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

      {editable && hasRole(me.role, "admin") && confirmed.length < l.maxPlayers && (
        <form
          action={fillLobbyWithTestPlayers}
          className="painel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4 sm:py-2 sm:pr-2"
        >
          <input type="hidden" name="id" value={id} />
          <p className="flex-1 text-sm text-zinc-300">
            Só para testar: completa as vagas com jogadores fictícios. Apague depois em Jogadores.
          </p>
          <SubmitButton pending="Criando…" className={`${buttonClass("secundario")} self-start sm:self-auto`}>
            Completar
          </SubmitButton>
        </form>
      )}

      {canCancel && (
        <div>
          <ConfirmButton
            action={cancelLobby}
            fields={{ id }}
            title="Cancelar este lobby?"
            text="Não dá para desfazer. Quem está nele recebe um aviso no sininho."
            yes="Sim, cancelar"
            pending="Cancelando…"
            no="Voltar"
            className={buttonClass("perigo")}
          >
            Cancelar este lobby
          </ConfirmButton>
        </div>
      )}
    </div>
  );
}
