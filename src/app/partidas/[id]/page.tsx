import Link from "next/link";
import { rpAsRating, rpLedger } from "@/lib/rp";
import { mapImage } from "@/components/map-art";
import { AoVer } from "@/components/ao-ver";
import { PlayerAvatar } from "@/components/player-avatar";
import {
  CHIP_ROW,
  ChipLink,
  Dash,
  Delta,
  Disclosure,
  MoreLink,
  MY_ROW,
  ResultMark,
  Score,
  TableBox,
} from "@/components/data";
import { Icon } from "@/components/icons";
import { PracticeTag } from "@/components/lobby-card";
import { Badge } from "@/components/ui";
import { notFound, redirect } from "next/navigation";
import { and, eq, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { dateTimeBR, formatLabel, timeBR } from "@/lib/format";
import { eventLine } from "@/lib/server-state";
import {
  average,
  estimatedReason,
  matchHighlights,
  matchMvp,
  matchSituation,
  officialMatch,
  scoreboard,
  type Highlight,
  type ScoreLine,
} from "@/lib/history";
import { canManageLobby, hasRole } from "@/lib/permissions";
import { timelineFor } from "@/lib/match-flow-db";
import { substitutionsOf } from "@/lib/complete-db";
import { connectInfo } from "@/lib/server-control";
import { matchToken } from "@/lib/crypto";
import { loadMatchCommand } from "@/lib/matchzy";
import { siteOrigin } from "@/lib/site";
import { tsJoinUrl } from "@/lib/teamspeak";
import { tsServer } from "@/lib/teamspeak-db";
import { LiveMatch } from "./live";
import { matchDetail } from "@/lib/history-db";
import { DEMO_RETENTION_DAYS, demoConfig, demoDownloadUrl, demosForMatch } from "@/lib/demos";
import type { AnyDb } from "@/lib/lobby-db";
import { mapsWon } from "@/lib/result";
import { sideLabel, type Team } from "@/lib/veto";
import { shareResult } from "@/lib/share-result";
import { ColumnGroups } from "./column-groups";
import { Correction } from "./correction";
import { ShareResultButton } from "./share-result";
import { Rematch } from "@/components/rematch";
import { rematchState } from "@/lib/rematch-db";
import { Dica, RatingBadge } from "@/components/rating-badge";
import { RATING_EXPLICACAO } from "@/lib/rating-faixas";
import { toRp } from "@/lib/balance";

export const metadata = { title: "Partida · RESENHA HUB" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const verb = { ban: "baniu", pick: "escolheu", side: "escolheu o lado" } as const;

export default async function PartidaPage({
  params,
  searchParams,
}: PageProps<"/partidas/[id]">) {
  const me = await requirePlayer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const d = await matchDetail(getDb() as AnyDb, id);
  if (!d) notFound();
  // Antes da liberação o lugar é o lobby. Liberada: esta página acompanha ao vivo.
  if (!d.finished && !d.voided) {
    if (d.lobbyStatus !== "live" || !d.releasedAt) redirect(`/lobbies/${d.lobbyId}`);
    const db = getDb() as AnyDb;
    const [timeline, withSteam] = [
      await timelineFor(db, d.id),
      await db
        .select({ id: schema.players.id })
        .from(schema.matchPlayers)
        .innerJoin(schema.players, eq(schema.players.id, schema.matchPlayers.playerId))
        .where(and(eq(schema.matchPlayers.matchId, d.id), isNotNull(schema.players.steamId64))),
    ];
    const inMatch = d.players.some((p) => p.playerId === me.id);
    const manager = canManageLobby(me, { createdBy: d.organizerId });
    const connect = inMatch || manager ? await connectInfo(d.serverId) : null;
    const [srv] = d.serverId
      ? await db
          .select({ rcon: isNotNull(schema.gameServers.rconPasswordEnc) })
          .from(schema.gameServers)
          .where(eq(schema.gameServers.id, d.serverId))
      : [];
    // Plano B do organizador: o site não conseguiu carregar no servidor.
    const pendingCommand =
      manager && !d.serverLoadedAt
        ? loadMatchCommand(`${await siteOrigin()}/api/matchzy/match/${d.serverMatchId}`, matchToken(d.serverMatchId))
        : null;
    const ts = await tsServer(db);
    const subs = await substitutionsOf(db, d.id);
    return (
      <LiveMatch
        d={d}
        me={me}
        timeline={timeline}
        connect={connect}
        realIds={new Set(withSteam.map((r) => r.id))}
        rcon={!!srv?.rcon}
        pendingCommand={pendingCommand}
        tsUrl={ts && tsJoinUrl(ts, me.nickname)}
        subs={subs}
      />
    );
  }

  const rematch = await rematchState(getDb() as AnyDb, d.lobbyId);
  const demoCfg = demoConfig();
  const demos = demoCfg ? await demosForMatch(getDb() as AnyDb, d.serverMatchId) : [];
  const timeline = await timelineFor(getDb() as AnyDb, d.id);
  const nickOf = new Map(d.players.map((p) => [p.playerId, p.nickname]));
  const sp = await searchParams;
  const mapParam = Number(Array.isArray(sp.mapa) ? sp.mapa[0] : sp.mapa);
  const mapOrder = d.maps.some((m) => m.order === mapParam) ? mapParam : null;
  // RP fixo por partida (rp.ts): antes e depois de cada um nesta partida.
  const rpMatch = d.practice ? undefined : (await rpLedger(getDb() as AnyDb)).byMatch.get(d.id);
  const players = d.players.map((p) => {
    const e = rpMatch?.get(p.playerId);
    return e ? { ...p, rpBefore: rpAsRating(e.before), rpAfter: rpAsRating(e.after) } : p;
  });
  const lines = scoreboard(players, d.stats, mapOrder, d.maps);
  const hasStats = d.stats.length > 0;
  // Situação dos dados: fora de "completa" (ou sem Rating no RP), Rating e MVP são estimados.
  const situation = matchSituation(d.maps, d.stats);
  const official = officialMatch(situation, d.players);
  const estimated = d.practice ? null : estimatedReason(situation, official);
  const won = mapsWon(d.maps);
  const team: Record<Team, string> = {
    A: `Time ${d.captain.A ?? "A"}`,
    B: `Time ${d.captain.B ?? "B"}`,
  };
  const myTeam = d.players.find((p) => p.playerId === me.id)?.team ?? null;
  const decider = (o: number) => d.format === "bo3" && o === 3;
  const mvp = hasStats ? matchMvp(lines) : null;
  const highlights = hasStats ? matchHighlights(lines) : [];
  // O time de quem vê vem primeiro; quem não jogou vê a ordem A x B, sem destaque de cor.
  const first: Team = myTeam ?? "A";
  const second: Team = first === "A" ? "B" : "A";
  const heroImg = d.maps[0] ? mapImage(d.maps[0].slug) ?? mapImage(d.maps[0].name) : null;
  const mvpMap = d.maps.find((m) => m.order === mapOrder);
  const mvpImg = mvpMap ? mapImage(mvpMap.slug) ?? mapImage(mvpMap.name) : heroImg;
  const scoreOf = (t: Team) =>
    d.format === "bo1" && d.maps[0]?.scoreA != null
      ? t === "A"
        ? d.maps[0].scoreA
        : d.maps[0].scoreB
      : won[t];
  // Imagem para compartilhar: sempre a série toda, mesmo com um mapa escolhido na página.
  const seriesLines = mapOrder === null ? lines : scoreboard(players, d.stats, null, d.maps);
  const share = shareResult({
    match: d,
    lines: seriesLines,
    mvp: matchMvp(seriesLines),
    situation,
    official,
    rp: rpMatch,
    teamName: team,
    score: { A: scoreOf("A"), B: scoreOf("B") },
  });
  const mapScore = (m: (typeof d.maps)[number], t: Team) => (t === "A" ? m.scoreA : m.scoreB);
  const chance = d.predictedWinA === null ? null : Math.round(d.predictedWinA * 100);
  const myWin = myTeam && d.winner ? myTeam === d.winner : null;
  const captain = (t: Team) => d.players.find((p) => p.playerId === d.captainId[t]);
  // Capitão ao lado do placar.
  const side = (t: Team) => {
    const left = t === first;
    return (
      <span
        style={{ "--de": left ? "-2.5rem" : "2.5rem" } as React.CSSProperties}
        className={`do-lado flex min-w-0 items-center gap-3 max-sm:flex-col-reverse max-sm:justify-end max-sm:gap-2 max-sm:text-center sm:gap-4 ${left ? "sm:text-right" : "sm:flex-row-reverse sm:text-left"}`}>
        <span className="min-w-0 max-w-full sm:flex-1">
          <span className={`block text-base leading-tight font-bold wrap-break-word min-[22.5rem]:text-xl sm:text-titulo ${t === myTeam ? "text-amber-300" : "text-zinc-100"}`}>
            {team[t]}
          </span>
          {myTeam && (
            <span className="block font-sans text-meta font-normal tracking-normal text-zinc-300 normal-case sm:text-sm">
              {t === myTeam ? "Seu time" : "Adversário"}
            </span>
          )}
        </span>
        <PlayerAvatar
          nickname={d.captain[t] ?? t}
          url={captain(t)?.avatarUrl}
          className={`size-14 bg-zinc-900 text-2xl text-zinc-100 ring-2 sm:size-20 sm:text-4xl ${t === myTeam ? "ring-amber-500" : "ring-zinc-400"}`}
        />
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-8">
      <section className="relative overflow-hidden rounded-cartao border border-zinc-700 bg-zinc-950">
        {heroImg && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={heroImg} alt="" aria-hidden className="absolute inset-0 size-full object-cover opacity-70" />
        )}
        <span aria-hidden className="absolute inset-0 bg-linear-to-b from-zinc-950/55 via-zinc-950/65 to-zinc-950/90" />
        {/* O resultado entra pela lateral e some antes do meio, para o mapa continuar aparecendo. */}
        {myWin !== null && (
          <span
            aria-hidden
            className={`absolute inset-0 bg-linear-to-r to-transparent to-55% ${myWin ? "from-vitoria/18 via-vitoria/6" : "from-derrota/24 via-derrota/8"} via-25%`}
          />
        )}
        <span
          aria-hidden
          className={`absolute inset-y-0 left-0 w-1.5 ${myWin === null ? "bg-linha-campo" : myWin ? "bg-vitoria" : "bg-derrota"}`}
        />
        <div className="relative flex flex-col items-center gap-3 py-5 pr-4 pl-5 text-center sm:p-6">
          <p className="flex flex-wrap items-center justify-center gap-2 text-sm text-zinc-100">
            {[...d.maps.map((m) => m.name), formatLabel[d.format]].join(", ")}
            {d.practice && <PracticeTag />}
          </p>
          {/* Os capitães chegam pelos lados e o placar bate no meio, no lugar da máscara do título. */}
          <h1 data-placar className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center py-1 gap-2 min-[22.5rem]:gap-3 sm:gap-6">
            {side(first)}
            <Score
              first={scoreOf(first)}
              second={scoreOf(second)}
              won={myWin}
              firstWon={d.winner ? d.winner === first : null}
              className="carimbo text-4xl [animation-delay:110ms] min-[22.5rem]:text-5xl sm:text-6xl"
            />
            {side(second)}
          </h1>
          {d.voided && <p className="text-sm text-ruim">Partida anulada: não vale para RP, ranking, stats nem temporada.</p>}
          {d.winner && (
            <p className="chega flex items-center justify-center gap-2 text-sm [animation-delay:140ms] sm:text-base">
              {myWin !== null && <ResultMark won={myWin} />}
              <Icon name="trofeu" className={`size-5 text-amber-300 ${myWin === null ? "" : "max-sm:hidden"}`} />
              <span>
                Vitória do <b className="font-semibold">{team[d.winner]}</b>
                {myWin !== null && (
                  <span className={myWin ? "text-vitoria" : "text-derrota-hi"}>, você {myWin ? "ganhou" : "perdeu"}</span>
                )}
              </span>
            </p>
          )}
          <p className="text-sm text-zinc-300">
            {[d.finishedAt && dateTimeBR.format(d.finishedAt), d.organizer && `por ${d.organizer}`, d.serverName].filter(Boolean).join(", ")}
          </p>
          {chance !== null && (
            <p className="text-meta text-zinc-300 text-balance">
              Previsão do balanceamento: {team[first]} {first === "A" ? chance : 100 - chance}%, {team[second]}{" "}
              {first === "A" ? 100 - chance : chance}%
            </p>
          )}
          {d.practice && (
            <p className="text-meta text-zinc-300">
              Partida de treino: não mexe em RP, ranking, temporada, conquistas nem comprometimento.
            </p>
          )}
        </div>
      </section>

      {share && <ShareResultButton data={share} />}

      <Rematch
        lobbyId={d.lobbyId}
        nextLobbyId={rematch.nextLobbyId}
        canStart={rematch.canStart && hasRole(me.role, "organizer")}
      />

      {mvp && (
        <section className="flex flex-col gap-3">
          <h2 className="section-title text-xl">
            Destaques{mapOrder !== null && `, ${d.maps.find((m) => m.order === mapOrder)?.name}`}
          </h2>
          <AoVer className="stagger grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <MvpCard line={mvp} teamName={team[mvp.team]} mapImg={mvpImg} showDelta={mapOrder === null && !d.practice} estimated={estimated} />
            <ul className="painel flex flex-col overflow-hidden">
              {highlights.map((h) => (
                <HighlightRow key={h.key} h={h} mine={h.line.playerId === me.id} />
              ))}
            </ul>
          </AoVer>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="section-title text-xl">Mapas</h2>
        <ul className="flex flex-col gap-2">
          {d.maps.map((m) => {
            const mine = mapScore(m, first);
            const theirs = mapScore(m, second);
            const jogado = mine != null && theirs != null;
            const ganhou = jogado && mine !== theirs ? mine > theirs : null;
            const img = mapImage(m.slug) ?? mapImage(m.name);
            return (
              <li key={m.order} className="painel relative flex min-h-20 items-center justify-between gap-4 overflow-hidden px-4 py-3">
                {img && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={img} alt="" aria-hidden className="absolute inset-y-0 right-0 h-full w-3/5 mask-l-from-30% mask-l-to-100% object-cover opacity-35" />
                )}
                <div className="relative min-w-0">
                  <h3 className="font-display text-2xl leading-tight font-bold text-zinc-100 uppercase">
                    {m.order}. {m.name}
                  </h3>
                  <p className="text-sm text-zinc-300">
                    {[
                      m.pickedBy
                        ? `escolha do ${team[m.pickedBy]}`
                        : d.veto.length
                          ? (decider(m.order) || d.format === "bo1") && "sobrou no veto"
                          : "sorteado",
                      m.teamAStartSide ? `${team.A} começa ${sideLabel[m.teamAStartSide]}` : "lado na faca",
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </div>
                <span className="relative shrink-0">
                  {jogado ? (
                    <Score first={mine} second={theirs} won={myTeam ? ganhou : null} firstWon={ganhou} className="text-3xl sm:text-4xl" />
                  ) : (
                    <span className="text-sm text-zinc-300">não jogado</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        {!d.veto.length && (
          <p className="text-sm text-zinc-300">
            <b className="font-medium text-zinc-100">Escolha dos mapas:</b> sorteados pelo organizador, lado decidido na faca.
          </p>
        )}
      </section>

      {d.veto.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="section-title text-xl">Veto</h2>
          <ol className="painel grid gap-x-6 gap-y-2 p-4 text-sm sm:grid-cols-2">
            {d.veto.map((v) => (
              <li key={v.step} className="flex gap-2">
                <span className="w-5 shrink-0 text-right text-zinc-400 tabular-nums">{v.step}.</span>
                <span className="min-w-0 wrap-anywhere">
                  <span className={v.team === myTeam ? "text-amber-300" : "text-zinc-300"}>{team[v.team]}</span>{" "}
                  <span className={v.kind === "ban" ? "text-ruim" : "text-ok"}>{verb[v.kind]}</span>{" "}
                  {v.kind === "side" && v.side ? `${sideLabel[v.side]} em ${v.mapName}` : v.mapName}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="section-title text-xl">Placar dos jogadores</h2>
        {d.maps.length > 1 && hasStats && (
          <nav aria-label="Placar por mapa" className={CHIP_ROW}>
            <ChipLink href={`/partidas/${d.id}`} active={mapOrder === null}>Série</ChipLink>
            {d.maps.map((m) => (
              <ChipLink key={m.order} href={`/partidas/${d.id}?mapa=${m.order}`} active={mapOrder === m.order}>
                {m.name}
              </ChipLink>
            ))}
          </nav>
        )}
        {!hasStats && (
          <p className="text-sm text-zinc-300">
            Sem stats do servidor nesta partida (só aparecem quando ela roda pelo MatchZy).
          </p>
        )}
        <ColumnGroups chips={hasStats}>
          {[first, second].map((t) => {
            const sel = mapOrder === null ? null : d.maps.find((m) => m.order === mapOrder);
            return (
              <ScoreTable
                key={t}
                title={team[t]}
                mine={t === myTeam}
                win={d.winner && (d.winner === t)}
                score={sel ? mapScore(sel, t) : scoreOf(t)}
                lines={lines.filter((l) => l.team === t)}
                meId={me.id}
                mvpId={mvp?.playerId ?? null}
                estimated={estimated !== null}
                showStats={hasStats}
                showDelta={mapOrder === null && !d.practice}
              />
            );
          })}
        </ColumnGroups>
        <Disclosure title="O que significa cada coluna">
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {COLUMNS.map(([sigla, texto]) => (
              <div key={sigla}>
                <dt className="inline font-medium text-zinc-100">{sigla}: </dt>
                <dd className="inline">{texto}</dd>
              </div>
            ))}
          </dl>
        </Disclosure>
      </section>

      {demoCfg && (
        <section className="flex flex-col gap-3">
          <h2 className="section-title text-xl">Demos</h2>
          {demos.length ? (
            <ul className="flex flex-wrap gap-2">
              {demos.map((x) => (
                <li key={x.mapNumber}>
                  <a
                    href={demoDownloadUrl(x.objectKey, demoCfg)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-controle border border-linha-campo bg-zinc-900 px-4 text-sm text-zinc-100 hover:border-amber-500 hover:text-amber-300"
                    rel="nofollow"
                  >
                    <Icon name="baixa" />
                    Mapa {x.mapNumber + 1}
                    {d.maps[x.mapNumber] ? `, ${d.maps[x.mapNumber].name}` : ""}
                    <span className="text-meta text-zinc-300">{Math.round(x.sizeBytes / 1_048_576)} MB</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-zinc-300">Nenhuma demo desta partida.</p>
          )}
          <p className="text-meta text-zinc-400">
            Demo do GOTV (abra no CS2 com playdemo). Fica guardada por {DEMO_RETENTION_DAYS} dias.
          </p>
        </section>
      )}

      {timeline.length > 0 && (
        <Disclosure title={`Eventos da partida (${timeline.length})`}>
          <ol className="flex max-h-96 flex-col gap-1 overflow-y-auto">
            {timeline.map((e) => (
              <li key={e.id} className="flex gap-3">
                <time className="w-12 shrink-0 text-zinc-400 tabular-nums">{timeBR.format(e.createdAt)}</time>
                <span>{eventLine(e.kind, e.playerId ? (nickOf.get(e.playerId) ?? null) : null, e.detail)}</span>
              </li>
            ))}
          </ol>
        </Disclosure>
      )}

      {hasRole(me.role, "admin") && (
        <Correction
          matchId={d.id}
          maps={d.maps.map((m) => ({ order: m.order, name: m.name, scoreA: m.scoreA, scoreB: m.scoreB }))}
          winner={d.winner}
          team={team}
        />
      )}

      <MoreLink href={`/lobbies/${d.lobbyId}`} className="self-start">Ver o lobby desta partida</MoreLink>
    </div>
  );
}

const COLUMNS = [
  ["ADR", "dano médio por round."],
  ["HS%", "kills com headshot."],
  ["KAST", "rounds com kill, assist, sobrevivência ou trade."],
  ["FK", "first kills."],
  ["3k+", "rounds com 3 kills ou mais."],
  ["Rating", "desempenho na partida (1,00 = média): abates, sobrevivência, multi-kills, dano, assistências e MVPs de round."],
  ["RP", "vitória +30 e derrota −25, ajustados pelo Rating (vitória de +10 a +50, derrota de −35 a −15)."],
] as const;

const n = (v: number | null) => (v === null ? <Dash /> : v);
const dec = (v: number | null) => (v === null ? <Dash /> : v.toFixed(1).replace(".", ","));
const dec2 = (v: number) => v.toFixed(2).replace(".", ",");

/** Destaque da página: carta do jogador de um lado, números grandes do outro, foto do mapa ao fundo. */
function MvpCard({
  line,
  teamName,
  mapImg,
  showDelta,
  estimated,
}: {
  line: ScoreLine;
  teamName: string;
  mapImg: string | null;
  showDelta: boolean;
  /** Motivo de o MVP ser estimado (nulo = oficial). */
  estimated: string | null;
}) {
  const stat = (label: string, value: React.ReactNode) => (
    <div className="flex flex-col-reverse">
      <dt className="text-sm text-zinc-300">{label}</dt>
      <dd className="font-display text-2xl leading-tight font-bold text-zinc-100 tabular-nums sm:text-3xl">{value}</dd>
    </div>
  );
  return (
    <div className="painel-destaque overflow-hidden">
      {mapImg && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mapImg} alt="" aria-hidden className="absolute inset-0 size-full mask-l-from-20% mask-l-to-90% object-cover opacity-20" />
      )}
      <div className="relative grid h-full grid-cols-[8.5rem_minmax(0,1fr)] gap-4 p-4 min-[22.5rem]:grid-cols-[9.5rem_minmax(0,1fr)] sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-6 sm:p-5">
        <Link
          href={`/jogadores/${line.playerId}`}
          className="group/mvp relative isolate flex flex-col items-center justify-center gap-3 overflow-hidden rounded-cartao border border-amber-500/60 bg-zinc-900 px-3 py-5 text-center sm:row-span-2"
        >
          {line.avatarUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={line.avatarUrl} alt="" aria-hidden referrerPolicy="no-referrer" className="absolute inset-0 -z-10 size-full scale-125 object-cover opacity-60 blur-md" />
          )}
          <span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-b from-amber-500/15 via-zinc-950/50 to-zinc-950/95" />
          <PlayerAvatar
            nickname={line.nickname}
            url={line.avatarUrl}
            className="chega size-24 bg-zinc-950 text-5xl text-amber-300 ring-3 ring-amber-500 [animation-delay:120ms] sm:size-32 sm:text-6xl"
          />
          <span className="max-w-full">
            <h3 className="font-display text-xl leading-tight font-bold wrap-anywhere text-zinc-100 uppercase min-[22.5rem]:text-2xl group-hover/mvp:underline sm:text-3xl">
              {line.nickname}
            </h3>
            <span className="block text-sm text-zinc-300">{teamName}</span>
          </span>
        </Link>
        <div className="flex flex-col items-end justify-between gap-3 sm:flex-row-reverse sm:items-start">
          <p className="text-right">
            <span className="carimbo origin-right flex items-center justify-end gap-1.5 font-display text-5xl leading-none font-bold text-amber-300 [animation-delay:120ms] sm:text-6xl">
              <Icon name="estrela" className="size-7 fill-current sm:size-9" />
              MVP
            </span>
            <span className="text-sm text-zinc-300">{estimated ? "estimado" : "da partida"}</span>
          </p>
          <div className="flex flex-col gap-1 max-sm:items-end">
            <RatingBadge value={line.impact} size="lg" />
            <Dica conteudo={RATING_EXPLICACAO}>
              <span className="text-sm text-zinc-300 underline decoration-dotted underline-offset-2">Rating</span>
            </Dica>
          </div>
        </div>
        <div className="flex flex-col justify-end gap-3 max-sm:col-span-2">
          <dl className="grid grid-cols-3 gap-4 sm:grid-cols-2">
            {stat("K/D/A", `${line.kills}/${line.deaths}/${line.assists}`)}
            {stat("ADR", dec(line.adr))}
            {stat("HS%", line.hsPct === null ? <Dash /> : <>{dec(line.hsPct)}%</>)}
            {line.kastPct !== null && stat("KAST", <>{dec(line.kastPct)}%</>)}
            {stat("K/D", line.kd === null ? <Dash /> : dec2(line.kd))}
            {showDelta && line.ratingDelta !== null && stat("RP", <Delta value={toRp(line.ratingAfter!) - toRp(line.ratingBefore)} />)}
          </dl>
          {estimated && <p className="text-meta text-zinc-300">{estimated}</p>}
        </div>
      </div>
      <span aria-hidden className="brilho" />
    </div>
  );
}

function HighlightRow({ h, mine }: { h: Highlight; mine: boolean }) {
  return (
    <li className="flex flex-1 border-t border-zinc-700/60 first:border-t-0">
      <Link href={`/jogadores/${h.line.playerId}`} className="flex min-h-14 flex-1 items-center gap-3 px-4 py-2 hover:bg-superficie-alta">
        <PlayerAvatar nickname={h.line.nickname} url={h.line.avatarUrl} className="size-9 bg-zinc-900 text-sm text-zinc-100 ring-1 ring-linha-campo" />
        <span className="min-w-0 flex-1 leading-snug">
          <span className={`block truncate font-medium ${mine ? "text-amber-300" : "text-zinc-100"}`}>{h.line.nickname}</span>
          <span className="block text-sm text-zinc-300">{h.label}</span>
        </span>
        <span className="font-display text-2xl font-bold text-zinc-100 tabular-nums">{h.value}</span>
      </Link>
    </li>
  );
}

/** Colunas por grupo no celular (ver ColumnGroups). No computador aparecem todas. */
const COL = {
  geral: "max-md:hidden max-md:group-data-[grupo=geral]/col:table-cell",
  duelo: "max-md:hidden max-md:group-data-[grupo=duelo]/col:table-cell",
  extras: "max-md:hidden max-md:group-data-[grupo=extras]/col:table-cell",
  /** K, D e A separados: só no computador; no celular viram "K/D/A". */
  pc: "max-md:hidden",
  kda: "hidden max-md:group-data-[grupo=geral]/col:table-cell",
};

function ScoreTable({
  title,
  mine,
  win,
  score,
  lines,
  meId,
  mvpId,
  estimated,
  showStats,
  showDelta,
}: {
  title: string;
  /** É o time de quem está vendo. */
  mine: boolean;
  /** Nulo = partida anulada, sem vencedor. */
  win: boolean | null;
  score: number | null;
  lines: ScoreLine[];
  meId: string;
  mvpId: string | null;
  /** Rating estimado (partida fora de "completa"): ganha "*". */
  estimated: boolean;
  showStats: boolean;
  showDelta: boolean;
}) {
  const hasKast = lines.some((l) => l.kastPct !== null);
  const hasDetail = lines.some((l) => (l.firstKills ?? 0) + (l.k3 ?? 0) + (l.clutchesWon ?? 0) > 0) || hasKast;
  const avgImpact = average(lines.map((l) => l.impact));
  const avgRating = average(lines.map((l) => l.ratingAfter ?? l.ratingBefore));
  // Como no topo: só o placar do meu time leva a cor do resultado.
  const tone = win === null ? "text-zinc-100" : mine ? (win ? "text-vitoria" : "text-derrota-hi") : "text-zinc-300";
  return (
    <TableBox>
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-zinc-700 px-4 py-3"
      >
        {score !== null && <span className={`font-display text-3xl leading-none font-bold tabular-nums ${tone}`}>{score}</span>}
        <h3 className={`min-w-0 font-display text-xl leading-tight font-bold wrap-anywhere ${mine ? "text-amber-300" : "text-zinc-100"}`}>{title}</h3>
        {mine && <Badge tone="ouro">Seu time</Badge>}
        {win && <Badge tone="vitoria">Vencedor</Badge>}
        <p className="ml-auto text-right text-meta text-zinc-300">
          {avgRating !== null && <span className="block">RP médio <b className="text-zinc-100 tabular-nums">{toRp(avgRating)}</b></span>}
          {avgImpact !== null && <span className="block">Rating médio <b className="text-zinc-100 tabular-nums">{dec2(avgImpact)}</b></span>}
        </p>
      </div>
      <table className="tabela">
        <thead>
          <tr>
            <th className="text-left">Jogador</th>
            {showStats && (
              <>
                <th className={COL.kda}>K/D/A</th>
                <th className={COL.pc}>K</th>
                <th className={COL.pc}>D</th>
                <th className={COL.pc}>A</th>
                <th className={COL.duelo}>+/−</th>
                <th className={COL.duelo}>K/D</th>
                <th className={COL.duelo}>ADR</th>
                <th className={COL.duelo}>HS%</th>
                {hasKast && <th className={COL.extras}>KAST</th>}
                {hasDetail && (
                  <>
                    <th className={COL.extras}>FK</th>
                    <th className={COL.extras}>3k+</th>
                    <th className={COL.extras}>Clutch</th>
                  </>
                )}
                <th className={COL.extras}>MVPs</th>
                <th className={COL.geral}>
                  <Dica conteudo={RATING_EXPLICACAO}>
                    <span className="underline decoration-dotted underline-offset-2">Rating</span>
                  </Dica>
                </th>
              </>
            )}
            {showDelta && <th className={COL.geral}>RP</th>}
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const me = l.playerId === meId;
            return (
              <tr key={l.playerId} className={me ? MY_ROW : ""}>
                <td className="relative h-14 w-full max-w-0 min-w-24 text-left md:h-12">
                  <div className="flex items-center gap-2">
                    <PlayerAvatar
                      nickname={l.nickname}
                      url={l.avatarUrl}
                      className={`size-7 text-sm ${me ? "bg-amber-500 text-zinc-950" : "bg-zinc-900 text-zinc-100 ring-1 ring-linha-campo"}`}
                    />
                    <Link
                      href={`/jogadores/${l.playerId}`}
                      className={`truncate font-medium after:absolute after:inset-0 hover:underline ${me ? "text-amber-300" : "text-zinc-100"}`}
                    >
                      {l.nickname}
                    </Link>
                    {l.playerId === mvpId && (
                      <span className="shrink-0 max-[22.5rem]:hidden" title={estimated ? "MVP estimado" : "MVP da partida"}>
                        <Badge tone="ouro">MVP</Badge>
                      </span>
                    )}
                  </div>
                </td>
                {showStats && (
                  <>
                    <td className={COL.kda}>{l.kills === null ? <Dash /> : `${l.kills}/${l.deaths}/${l.assists}`}</td>
                    <td className={COL.pc}>{n(l.kills)}</td>
                    <td className={COL.pc}>{n(l.deaths)}</td>
                    <td className={COL.pc}>{n(l.assists)}</td>
                    <td className={COL.duelo}>{l.diff === null ? <Dash /> : <Delta value={l.diff} />}</td>
                    <td className={COL.duelo}>{l.kd === null ? <Dash /> : dec2(l.kd)}</td>
                    <td className={COL.duelo}>{dec(l.adr)}</td>
                    <td className={COL.duelo}>{l.hsPct === null ? <Dash /> : `${Math.round(l.hsPct)}%`}</td>
                    {hasKast && <td className={COL.extras}>{l.kastPct === null ? <Dash /> : `${Math.round(l.kastPct)}%`}</td>}
                    {hasDetail && (
                      <>
                        <td className={COL.extras}>{n(l.firstKills)}</td>
                        <td className={COL.extras}>{l.k3 === null ? <Dash /> : (l.k3 ?? 0) + (l.k4 ?? 0) + (l.aces ?? 0)}</td>
                        <td className={COL.extras}>{n(l.clutchesWon)}</td>
                      </>
                    )}
                    <td className={COL.extras}>{n(l.mvps)}</td>
                    <td className={COL.geral}>
                      <span className="inline-flex items-center gap-0.5" title={l.fewRounds ? "Jogou menos da metade dos rounds: não conta" : estimated ? "Rating estimado" : undefined}>
                        <RatingBadge value={l.impact} />
                        {estimated && l.impact !== null && <span className="text-zinc-300">*</span>}
                      </span>
                      {l.fewRounds && <span className="block pb-1 text-meta whitespace-normal text-zinc-400">poucos rounds, não conta</span>}
                    </td>
                  </>
                )}
                {showDelta && (
                  <td className={COL.geral}>
                    {l.ratingAfter === null ? (
                      <Dash />
                    ) : (
                      <span className="inline-flex gap-x-1.5 max-md:flex-col-reverse max-md:items-end max-md:leading-snug">
                        <span className="max-md:text-meta max-md:text-zinc-400">{toRp(l.ratingAfter)}</span>
                        <Delta value={toRp(l.ratingAfter) - toRp(l.ratingBefore)} />
                      </span>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableBox>
  );
}
