import Link from "next/link";
import { rpAsRating, rpLedger } from "@/lib/rp";
import { mapArtStyle, mapImage } from "@/components/map-art";
import { PlayerAvatar } from "@/components/player-avatar";
import { PracticeBadge } from "@/components/practice-badge";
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
  signed,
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
import { Correction } from "./correction";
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
  const estimated = d.practice ? null : estimatedReason(situation, officialMatch(situation, d.players));
  const won = mapsWon(d.maps);
  const team: Record<Team, string> = {
    A: `Time ${d.captain.A ?? "A"}`,
    B: `Time ${d.captain.B ?? "B"}`,
  };
  const myTeam = d.players.find((p) => p.playerId === me.id)?.team ?? null;
  const decider = (o: number) => d.format === "bo3" && o === 3;
  const mvp = hasStats ? matchMvp(lines) : null;
  const highlights = hasStats ? matchHighlights(lines) : [];
  const myWin = myTeam && d.winner ? myTeam === d.winner : null;
  const heroImg = d.maps[0] ? mapImage(d.maps[0].slug) ?? mapImage(d.maps[0].name) : null;
  const scoreOf = (t: Team) =>
    d.format === "bo1" && d.maps[0]?.scoreA != null
      ? t === "A"
        ? d.maps[0].scoreA
        : d.maps[0].scoreB
      : won[t];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-zinc-400">
          {d.finishedAt && dateTimeBR.format(d.finishedAt)} · {formatLabel[d.format]}
          {d.serverName && ` · ${d.serverName}`}
          {d.organizer && ` · por ${d.organizer}`}
          {d.practice && <PracticeBadge className="ml-2" />}
        </p>
        {d.practice && (
          <p className="text-sm text-zinc-500">
            Partida de treino: não mexe em RP, ranking, temporada, conquistas nem comprometimento.
          </p>
        )}
      </div>

      <section
        className={`relative flex overflow-hidden rounded-2xl border bg-zinc-950 ${
          myWin === null ? "border-amber-500/30" : myWin ? "border-emerald-500/40" : "border-red-500/40"
        }`}
      >
        {heroImg && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={heroImg} alt="" aria-hidden className="absolute inset-0 size-full object-cover opacity-60" />
        )}
        <span
          aria-hidden
          className={`absolute inset-0 ${
            myWin === null
              ? "bg-[radial-gradient(80%_120%_at_50%_0%,rgb(232_159_26/0.22),transparent_60%),linear-gradient(180deg,rgb(11_9_7/0.55),#0b0907)]"
              : myWin
                ? "bg-[radial-gradient(80%_120%_at_50%_0%,rgb(52_211_153/0.22),transparent_60%),linear-gradient(180deg,rgb(11_9_7/0.55),#0b0907)]"
                : "bg-[radial-gradient(80%_120%_at_50%_0%,rgb(239_68_68/0.22),transparent_60%),linear-gradient(180deg,rgb(11_9_7/0.55),#0b0907)]"
          }`}
        />
        <span
          aria-hidden
          className={`relative w-1.5 shrink-0 ${myWin === null ? "bg-amber-500" : myWin ? "bg-emerald-400" : "bg-red-500"}`}
        />
        <div className="relative flex min-w-0 flex-1 flex-col gap-3 p-4 sm:p-6">
          <p className="eyebrow text-center text-zinc-300/90">
            {d.maps.map((m) => m.name).join(" · ")} · {formatLabel[d.format]}
          </p>
          <div className="flex items-center justify-between gap-3">
            <span className={`min-w-0 flex-1 truncate font-display text-lg font-bold uppercase sm:text-2xl ${d.winner === "A" ? "text-amber-400" : "text-zinc-300"}`}>
              {team.A}
            </span>
            <span className="shrink-0 font-display text-5xl leading-none font-bold tabular-nums drop-shadow sm:text-6xl">
              <span className={d.winner === "A" ? "text-cream" : "text-zinc-400"}>{scoreOf("A")}</span>
              <span className="mx-2 text-zinc-500">:</span>
              <span className={d.winner === "B" ? "text-cream" : "text-zinc-400"}>{scoreOf("B")}</span>
            </span>
            <span className={`min-w-0 flex-1 truncate text-right font-display text-lg font-bold uppercase sm:text-2xl ${d.winner === "B" ? "text-amber-400" : "text-zinc-300"}`}>
              {team.B}
            </span>
          </div>
          {d.voided && (
            <p className="text-center text-sm text-red-400">
              Partida anulada: não vale para RP, ranking, stats nem temporada.
            </p>
          )}
          {d.winner && (
            <p className="flex flex-wrap items-center justify-center gap-2 text-center text-sm">
              {myWin !== null && (
                <span
                  className={`flex size-6 items-center justify-center rounded font-display font-bold text-zinc-950 ${myWin ? "bg-emerald-400" : "bg-red-500"}`}
                >
                  {myWin ? "V" : "D"}
                </span>
              )}
              <span>
                🏆 Vitória do <span className="font-semibold">{team[d.winner]}</span>
                {myTeam && (
                  <span className={myWin ? "text-emerald-400" : "text-red-400"}>
                    {" "}· você {myWin ? "ganhou" : "perdeu"}
                  </span>
                )}
              </span>
            </p>
          )}
          {d.predictedWinA !== null && (
            <p className="text-center text-xs text-zinc-400">
              Previsão do balanceamento: {team.A} {Math.round(d.predictedWinA * 100)}% ·{" "}
              {team.B} {100 - Math.round(d.predictedWinA * 100)}%
            </p>
          )}
        </div>
      </section>

      <Rematch
        lobbyId={d.lobbyId}
        nextLobbyId={rematch.nextLobbyId}
        canStart={rematch.canStart && hasRole(me.role, "organizer")}
      />

      {mvp && (
        <section className="flex flex-col gap-3">
          <h2 className="section-title text-lg">
            Destaques{mapOrder !== null && ` · ${d.maps.find((m) => m.order === mapOrder)?.name}`}
          </h2>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <MvpCard line={mvp} teamName={team[mvp.team]} won={d.winner === mvp.team} showDelta={mapOrder === null && !d.practice} estimated={estimated} />
            <ul className="stagger flex flex-col gap-2">
              {highlights.map((h) => (
                <HighlightRow key={h.key} h={h} />
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="section-title text-lg">Mapas</h2>
        <ul className="flex flex-col gap-2">
          {d.maps.map((m) => {
            const w = m.scoreA != null && m.scoreB != null ? (m.scoreA > m.scoreB ? "A" : m.scoreB > m.scoreA ? "B" : null) : null;
            return (
              <li
                key={m.order}
                style={mapArtStyle(m.name)}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 overflow-hidden rounded-xl border border-zinc-800 px-4 py-3 shadow-[inset_70px_0_60px_-30px_rgb(0_0_0/0.55)]"
              >
                <span className="eyebrow text-zinc-300/80">Mapa {m.order}</span>
                <span className="font-display text-xl font-bold uppercase text-cream">{m.name}</span>
                <span className="text-xs text-zinc-300/80">
                  {m.pickedBy
                    ? `escolha do ${team[m.pickedBy]}`
                    : d.veto.length
                      ? decider(m.order) || d.format === "bo1"
                        ? "sobrou no veto"
                        : ""
                      : "sorteado"}
                  {m.teamAStartSide
                    ? ` · ${team.A} começa ${sideLabel[m.teamAStartSide]}`
                    : " · lado na faca"}
                </span>
                <span className="ml-auto font-display text-2xl font-bold tabular-nums text-cream drop-shadow">
                  {m.scoreA != null && m.scoreB != null ? (
                    <>
                      <span className={w === "A" ? "text-amber-400" : ""}>{m.scoreA}</span>
                      {" x "}
                      <span className={w === "B" ? "text-amber-400" : ""}>{m.scoreB}</span>
                    </>
                  ) : (
                    <span className="text-sm font-normal text-zinc-500">não jogado</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="section-title text-lg">
          {d.veto.length ? "Veto" : "Escolha dos mapas"}
        </h2>
        {d.veto.length ? (
          <ol className="flex flex-col gap-1 text-sm">
            {d.veto.map((v) => (
              <li key={v.step} className="flex gap-2">
                <span className="w-5 text-right tabular-nums text-zinc-500">{v.step}.</span>
                <span>
                  {team[v.team]}{" "}
                  <span className={v.kind === "ban" ? "text-red-400" : "text-emerald-400"}>
                    {verb[v.kind]}
                  </span>{" "}
                  {v.kind === "side" && v.side
                    ? `${sideLabel[v.side]} em ${v.mapName}`
                    : v.mapName}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-zinc-400">
            Mapas sorteados pelo organizador, lado decidido na faca.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-title text-lg">Placar dos jogadores</h2>
          {d.maps.length > 1 && hasStats && (
            <nav className="flex gap-1 text-sm">
              <Tab href={`/partidas/${d.id}`} active={mapOrder === null}>Série</Tab>
              {d.maps.map((m) => (
                <Tab key={m.order} href={`/partidas/${d.id}?mapa=${m.order}`} active={mapOrder === m.order}>
                  {m.name}
                </Tab>
              ))}
            </nav>
          )}
        </div>
        {!hasStats && (
          <p className="text-xs text-zinc-500">
            Sem stats do servidor nesta partida (só aparecem quando ela roda pelo MatchZy).
          </p>
        )}
        {(["A", "B"] as const).map((t) => {
          const sel = mapOrder === null ? null : d.maps.find((m) => m.order === mapOrder);
          const sc = sel
            ? t === "A"
              ? sel.scoreA
              : sel.scoreB
            : scoreOf(t);
          return (
            <ScoreTable
              key={t}
              title={team[t]}
              win={d.winner === t}
              score={sc}
              lines={lines.filter((l) => l.team === t)}
              meId={me.id}
              mvpId={mvp?.playerId ?? null}
              estimated={estimated !== null}
              showStats={hasStats}
              showDelta={mapOrder === null && !d.practice}
            />
          );
        })}
        <p className="text-xs text-zinc-400">
          <span className="sm:hidden">Arraste a tabela para o lado para ver tudo. </span>ADR = dano médio por round · HS% = kills com
          headshot · KAST = rounds com kill, assist, sobrevivência ou trade · FK = first kills ·
          3k+ = rounds com 3 kills ou mais · Rating = desempenho na partida (1,00 = média): abates,
          sobrevivência, multi-kills, dano, assistências e MVPs de round · RP: vitória +30 e derrota −25, ajustados pelo Rating (vitória de +10 a +50, derrota de −35 a −15).
        </p>
      </section>

      {demoCfg && (
        <section className="flex flex-col gap-2">
          <h2 className="section-title text-lg">Demos</h2>
          {demos.length ? (
            <ul className="flex flex-wrap gap-2">
              {demos.map((x) => (
                <li key={x.mapNumber}>
                  <a
                    href={demoDownloadUrl(x.objectKey, demoCfg)}
                    className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-sm text-cream hover:border-zinc-500"
                    rel="nofollow"
                  >
                    ⬇ Mapa {x.mapNumber + 1}
                    {d.maps[x.mapNumber] ? ` · ${d.maps[x.mapNumber].name}` : ""}
                    <span className="text-xs text-zinc-500">{Math.round(x.sizeBytes / 1_048_576)} MB</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-zinc-500">Nenhuma demo desta partida.</p>
          )}
          <p className="text-xs text-zinc-500">
            Demo do GOTV (abra no CS2 com playdemo). Fica guardada por {DEMO_RETENTION_DAYS} dias.
          </p>
        </section>
      )}

      {timeline.length > 0 && (
        <details className="rounded-xl border border-zinc-800 p-4 text-sm">
          <summary className="cursor-pointer font-semibold text-zinc-300">Eventos da partida ({timeline.length})</summary>
          <ol className="mt-3 flex max-h-96 flex-col gap-1 overflow-y-auto">
            {timeline.map((e) => (
              <li key={e.id} className="flex gap-3">
                <time className="w-12 shrink-0 font-mono text-xs text-zinc-500 tabular-nums">{timeBR.format(e.createdAt)}</time>
                <span className="text-zinc-300">{eventLine(e.kind, e.playerId ? (nickOf.get(e.playerId) ?? null) : null, e.detail)}</span>
              </li>
            ))}
          </ol>
        </details>
      )}

      {hasRole(me.role, "admin") && (
        <Correction
          matchId={d.id}
          maps={d.maps.map((m) => ({ order: m.order, name: m.name, scoreA: m.scoreA, scoreB: m.scoreB }))}
          winner={d.winner}
          team={team}
        />
      )}

      <Link href={`/lobbies/${d.lobbyId}`} className="text-sm text-zinc-500 hover:text-zinc-300">
        Ver o lobby desta partida →
      </Link>
    </div>
  );
}

function Tab({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={`rounded-md px-2.5 py-1 ${active ? "bg-amber-500 font-semibold text-zinc-950" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"}`}
    >
      {children}
    </Link>
  );
}

const dash = <span className="text-zinc-600">–</span>;
const n = (v: number | null) => (v === null ? dash : v);
const dec = (v: number | null) => (v === null ? dash : v.toFixed(1).replace(".", ","));
const dec2 = (v: number) => v.toFixed(2).replace(".", ",");


function MvpCard({
  line,
  teamName,
  won,
  showDelta,
  estimated,
}: {
  line: ScoreLine;
  teamName: string;
  won: boolean;
  showDelta: boolean;
  /** Motivo de o MVP ser estimado (nulo = oficial). */
  estimated: string | null;
}) {
  const stat = (label: string, value: React.ReactNode) => (
    <div className="flex flex-col items-center">
      <span className="font-display text-2xl font-bold tabular-nums text-cream">{value}</span>
      <span className="text-xs text-zinc-400">{label}</span>
    </div>
  );
  return (
    <div className="relative flex flex-col items-center justify-center gap-3 overflow-hidden rounded-2xl border border-amber-500/40 bg-zinc-900 bg-[radial-gradient(120%_60%_at_50%_0%,rgb(232_159_26/0.2),transparent)] p-5">
      <span className="flex items-center gap-1.5 font-display text-lg font-bold uppercase tracking-wide text-amber-400">
        <span aria-hidden>★</span> {estimated ? "MVP estimado" : "MVP da partida"}
      </span>
      {estimated && <p className="text-center text-xs text-zinc-400">{estimated}</p>}
      <Link href={`/jogadores/${line.playerId}`} className="flex flex-col items-center gap-2">
        <PlayerAvatar
          nickname={line.nickname}
          url={line.avatarUrl}
          className="size-24 bg-zinc-800 text-4xl text-cream ring-2 ring-amber-500/70"
        />
        <span className="max-w-full truncate font-display text-2xl font-bold text-cream hover:underline">
          {line.nickname}
        </span>
      </Link>
      <span className={`text-xs ${won ? "text-emerald-400" : "text-red-400"}`}>
        {teamName} · {won ? "vitória" : "derrota"}
      </span>
      <div className="flex flex-col items-center">
        <RatingBadge value={line.impact} size="lg" />
        <Dica conteudo={RATING_EXPLICACAO}>
          <span className="mt-1 text-xs text-zinc-400 underline decoration-dotted underline-offset-2">Rating</span>
        </Dica>
      </div>
      <div className="grid w-full grid-cols-2 gap-y-3 sm:grid-cols-3">
        {stat("K/D/A", `${line.kills}/${line.deaths}/${line.assists}`)}
        {stat("ADR", dec(line.adr))}
        {stat("% de HS", line.hsPct === null ? "–" : `${dec(line.hsPct)}%`)}
        {line.kastPct !== null && stat("KAST", `${dec(line.kastPct)}%`)}
        {stat("K/D", line.kd === null ? "–" : dec2(line.kd))}
        {showDelta && line.ratingDelta !== null &&
          stat(
            "RP",
            <span className={line.ratingDelta > 0 ? "text-emerald-400" : line.ratingDelta < 0 ? "text-red-400" : ""}>
              {signed(toRp(line.ratingAfter!) - toRp(line.ratingBefore), 0)}
            </span>,
          )}
      </div>
    </div>
  );
}

function HighlightRow({ h }: { h: Highlight }) {
  return (
    <li>
      <Link
        href={`/jogadores/${h.line.playerId}`}
        className="flex items-center gap-3 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/70 py-2 pr-4 hover:border-zinc-600"
      >
        <span aria-hidden className={`w-1 self-stretch ${h.line.team === "A" ? "bg-sky-400" : "bg-amber-500"}`} />
        <PlayerAvatar nickname={h.line.nickname} url={h.line.avatarUrl} className="size-10 bg-zinc-800 text-base text-cream" />
        <span className="min-w-0 flex-1 truncate font-semibold">{h.line.nickname}</span>
        <span className="flex flex-col items-end leading-tight">
          <span className="font-display text-2xl font-bold tabular-nums text-cream">{h.value}</span>
          <span className="text-xs text-zinc-400">{h.label}</span>
        </span>
      </Link>
    </li>
  );
}

function ScoreTable({
  title,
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
  win: boolean;
  score: number | null;
  lines: ScoreLine[];
  meId: string;
  mvpId: string | null;
  /** Rating estimado (partida fora de "completa"): ganha "*". */
  estimated: boolean;
  showStats: boolean;
  showDelta: boolean;
}) {
  const th = "whitespace-nowrap px-2 py-2 text-right font-normal";
  const td = "whitespace-nowrap px-2 py-2.5 text-right tabular-nums";
  const hasKast = lines.some((l) => l.kastPct !== null);
  const hasDetail = lines.some((l) => (l.firstKills ?? 0) + (l.k3 ?? 0) + (l.clutchesWon ?? 0) > 0) || hasKast;
  const avgImpact = average(lines.map((l) => l.impact));
  const avgRating = average(lines.map((l) => l.ratingAfter ?? l.ratingBefore));
  const sticky = "sticky left-0 z-10 bg-zinc-950";
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
      <div className={`flex items-center gap-3 border-b border-zinc-800 px-3 py-2.5 ${win ? "bg-emerald-500/10" : "bg-red-500/5"}`}>
        {score !== null && (
          <span className={`font-display text-3xl font-bold tabular-nums ${win ? "text-emerald-400" : "text-red-400"}`}>{score}</span>
        )}
        <span className={`min-w-0 flex-1 truncate font-semibold ${win ? "text-amber-400" : "text-zinc-300"}`}>
          {title} {win && "🏆"}
        </span>
        <span className="flex shrink-0 flex-col items-end text-xs leading-tight text-zinc-400">
          {avgRating !== null && <span>RP médio <b className="text-cream tabular-nums">{toRp(avgRating)}</b></span>}
          {avgImpact !== null && <span>Rating médio <b className="tabular-nums text-cream">{dec2(avgImpact)}</b></span>}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs sm:text-sm">
          <thead className="text-zinc-400">
            <tr>
              <th className={`${sticky} px-3 py-2 text-left font-normal`}>Jogador</th>
              {showStats && (
                <>
                  <th className={th}>K</th>
                  <th className={th}>D</th>
                  <th className={th}>A</th>
                  <th className={th}>+/−</th>
                  <th className={th}>K/D</th>
                  <th className={th}>ADR</th>
                  <th className={th}>HS%</th>
                  {hasKast && <th className={th}>KAST</th>}
                  {hasDetail && (
                    <>
                      <th className={th}>FK</th>
                      <th className={th}>3k+</th>
                      <th className={th}>Clutch</th>
                    </>
                  )}
                  <th className={th}>MVPs</th>
                  <th className={th}>
                    <Dica conteudo={RATING_EXPLICACAO}>
                      <span className="underline decoration-dotted underline-offset-2">Rating</span>
                    </Dica>
                  </th>
                </>
              )}
              {showDelta && <th className={`${th} pr-3`}>RP</th>}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const mine = l.playerId === meId;
              return (
                <tr key={l.playerId} className={`border-t border-zinc-800/80 ${mine ? "bg-amber-500/10" : ""}`}>
                  <td className={`${sticky} max-w-36 px-3 py-2 sm:max-w-48 ${mine ? "bg-[#1c160c]" : ""}`}>
                    <Link href={`/jogadores/${l.playerId}`} className="flex items-center gap-2 hover:underline">
                      <span className="relative">
                        <PlayerAvatar nickname={l.nickname} url={l.avatarUrl} className="size-7 bg-zinc-800 text-xs text-cream" />
                        {l.playerId === mvpId && (
                          <span title={estimated ? "MVP estimado" : "MVP"} className="absolute -top-1 -right-1 flex size-3.5 items-center justify-center rounded-sm bg-amber-400 text-[9px] leading-none text-zinc-950">
                            ★
                          </span>
                        )}
                      </span>
                      <span className={`truncate ${mine ? "font-semibold text-amber-400" : ""}`}>{l.nickname}</span>
                    </Link>
                  </td>
                  {showStats && (
                    <>
                      <td className={`${td} font-semibold text-cream`}>{n(l.kills)}</td>
                      <td className={td}>{n(l.deaths)}</td>
                      <td className={td}>{n(l.assists)}</td>
                      <td className={`${td} ${l.diff === null ? "" : l.diff > 0 ? "text-emerald-400" : l.diff < 0 ? "text-red-400" : ""}`}>
                        {l.diff === null ? dash : l.diff > 0 ? `+${l.diff}` : l.diff < 0 ? `−${-l.diff}` : 0}
                      </td>
                      <td className={td}>{l.kd === null ? dash : dec2(l.kd)}</td>
                      <td className={td}>{dec(l.adr)}</td>
                      <td className={td}>{l.hsPct === null ? dash : `${Math.round(l.hsPct)}%`}</td>
                      {hasKast && <td className={td}>{l.kastPct === null ? dash : `${Math.round(l.kastPct)}%`}</td>}
                      {hasDetail && (
                        <>
                          <td className={td}>{n(l.firstKills)}</td>
                          <td className={td}>{l.k3 === null ? dash : (l.k3 ?? 0) + (l.k4 ?? 0) + (l.aces ?? 0)}</td>
                          <td className={td}>{n(l.clutchesWon)}</td>
                        </>
                      )}
                      <td className={td}>{n(l.mvps)}</td>
                      <td className={td}>
                        <span className="inline-flex items-center gap-0.5" title={l.fewRounds ? "Jogou menos da metade dos rounds: não conta" : estimated ? "Rating estimado" : undefined}>
                          <RatingBadge value={l.impact} />
                          {estimated && l.impact !== null && <span className="text-zinc-400">*</span>}
                        </span>
                        {l.fewRounds && <span className="block text-[10px] text-zinc-500">poucos rounds, não conta</span>}
                      </td>
                    </>
                  )}
                  {showDelta && (
                    <td className={`${td} pr-3`}>
                      {l.ratingAfter === null ? (
                        dash
                      ) : (
                        <>
                          <span className="text-zinc-400">{toRp(l.ratingAfter)}</span>{" "}
                          <span className={l.ratingDelta! > 0 ? "text-emerald-400" : l.ratingDelta! < 0 ? "text-red-400" : "text-zinc-500"}>
                            ({signed(toRp(l.ratingAfter) - toRp(l.ratingBefore), 0)})
                          </span>
                        </>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
