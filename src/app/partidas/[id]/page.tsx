import Link from "next/link";
import { mapBackground } from "@/components/map-art";
import { PracticeBadge } from "@/components/practice-badge";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { dateTimeBR, formatLabel } from "@/lib/format";
import { scoreboard, signed, type ScoreLine } from "@/lib/history";
import { hasRole } from "@/lib/permissions";
import { matchDetail } from "@/lib/history-db";
import type { AnyDb } from "@/lib/lobby-db";
import { mapsWon } from "@/lib/result";
import { sideLabel, type Team } from "@/lib/veto";
import { Correction } from "./correction";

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
  // Partida ainda rolando: o lugar dela é o lobby.
  if (!d.finished && !d.voided) redirect(`/lobbies/${d.lobbyId}`);

  const sp = await searchParams;
  const mapParam = Number(Array.isArray(sp.mapa) ? sp.mapa[0] : sp.mapa);
  const mapOrder = d.maps.some((m) => m.order === mapParam) ? mapParam : null;
  const lines = scoreboard(d.players, d.stats, mapOrder);
  const hasStats = d.stats.length > 0;
  const won = mapsWon(d.maps);
  const team: Record<Team, string> = {
    A: `Time ${d.captain.A ?? "A"}`,
    B: `Time ${d.captain.B ?? "B"}`,
  };
  const myTeam = d.players.find((p) => p.playerId === me.id)?.team ?? null;
  const decider = (o: number) => d.format === "bo3" && o === 3;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/partidas" className="text-sm text-zinc-500 hover:text-zinc-300">
          ← Partidas
        </Link>
        <p className="text-sm text-zinc-400">
          {d.finishedAt && dateTimeBR.format(d.finishedAt)} · {formatLabel[d.format]}
          {d.serverName && ` · ${d.serverName}`}
          {d.organizer && ` · por ${d.organizer}`}
          {d.practice && <PracticeBadge className="ml-2" />}
        </p>
        {d.practice && (
          <p className="text-sm text-zinc-500">
            Partida de treino: não mexe em rating, patente, ranking, temporada, conquistas nem comprometimento.
          </p>
        )}
      </div>

      <section className="relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-amber-500/30 bg-[radial-gradient(80%_120%_at_50%_0%,rgb(232_159_26/0.18),transparent_60%),linear-gradient(180deg,#1d1710,#110e0a)] p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <span className={`min-w-0 flex-1 truncate font-display text-lg font-bold uppercase sm:text-2xl ${d.winner === "A" ? "text-amber-400" : "text-zinc-300"}`}>
            {team.A}
          </span>
          <span className="shrink-0 font-display text-5xl leading-none font-bold tabular-nums text-cream sm:text-6xl">
            {d.format === "bo1" && d.maps[0]?.scoreA != null
              ? `${d.maps[0].scoreA} x ${d.maps[0].scoreB}`
              : `${won.A} x ${won.B}`}
          </span>
          <span className={`min-w-0 flex-1 truncate text-right font-display text-lg font-bold uppercase sm:text-2xl ${d.winner === "B" ? "text-amber-400" : "text-zinc-300"}`}>
            {team.B}
          </span>
        </div>
        {d.voided && (
          <p className="text-center text-sm text-red-400">
            Partida anulada: não vale para rating, ranking, stats nem temporada.
          </p>
        )}
        {d.winner && (
          <p className="text-center text-sm">
            🏆 Vitória do <span className="font-semibold">{team[d.winner]}</span>
            {myTeam && (
              <span className={myTeam === d.winner ? "text-emerald-400" : "text-red-400"}>
                {" "}· você {myTeam === d.winner ? "ganhou" : "perdeu"}
              </span>
            )}
          </p>
        )}
        {d.predictedWinA !== null && (
          <p className="text-center text-xs text-zinc-500">
            Previsão do balanceamento: {team.A} {Math.round(d.predictedWinA * 100)}% ·{" "}
            {team.B} {100 - Math.round(d.predictedWinA * 100)}%
          </p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="section-title text-lg">Mapas</h2>
        <ul className="flex flex-col gap-2">
          {d.maps.map((m) => {
            const w = m.scoreA != null && m.scoreB != null ? (m.scoreA > m.scoreB ? "A" : m.scoreB > m.scoreA ? "B" : null) : null;
            return (
              <li
                key={m.order}
                style={{ backgroundImage: mapBackground(m.name) }}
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
        {(["A", "B"] as const).map((t) => (
          <ScoreTable
            key={t}
            title={team[t]}
            win={d.winner === t}
            lines={lines.filter((l) => l.team === t)}
            meId={me.id}
            showStats={hasStats}
            showDelta={mapOrder === null && !d.practice}
          />
        ))}
        <p className="text-xs text-zinc-500">
          ADR = dano médio por round · HS% = kills com headshot · Rating = OpenSkill
          (μ − 3σ), muda só com a série inteira.
        </p>
      </section>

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

function ScoreTable({
  title,
  win,
  lines,
  meId,
  showStats,
  showDelta,
}: {
  title: string;
  win: boolean;
  lines: ScoreLine[];
  meId: string;
  showStats: boolean;
  showDelta: boolean;
}) {
  const th = "whitespace-nowrap px-1.5 py-2 text-right font-normal sm:px-2";
  const td = "whitespace-nowrap px-1.5 py-2 text-right tabular-nums sm:px-2";
  const mvp = "hidden sm:table-cell";
  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-800">
      <p className={`border-b border-zinc-800 bg-zinc-900 px-3 py-2 text-sm font-semibold ${win ? "text-amber-400" : "text-zinc-300"}`}>
        {title} {win && "🏆"}
      </p>
      <table className="w-full text-xs sm:text-sm">
        <thead className="text-zinc-500">
          <tr>
            <th className="px-3 py-1.5 text-left font-normal">Jogador</th>
            {showStats && (
              <>
                <th className={th}>K</th>
                <th className={th}>D</th>
                <th className={th}>A</th>
                <th className={th}>+/−</th>
                <th className={th}>ADR</th>
                <th className={th}>HS%</th>
                <th className={`${th} ${mvp}`}>MVP</th>
              </>
            )}
            {showDelta && <th className={`${th} pr-3`}>Rating</th>}
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.playerId} className={`border-t border-zinc-800 ${l.playerId === meId ? "bg-amber-500/10" : ""}`}>
              <td className="max-w-28 truncate px-3 py-2 sm:max-w-40">
                <Link href={`/jogadores/${l.playerId}`} className={`hover:underline ${l.playerId === meId ? "font-semibold text-amber-400" : ""}`}>
                  {l.nickname}
                </Link>
              </td>
              {showStats && (
                <>
                  <td className={td}>{n(l.kills)}</td>
                  <td className={td}>{n(l.deaths)}</td>
                  <td className={td}>{n(l.assists)}</td>
                  <td className={`${td} ${l.diff === null ? "" : l.diff > 0 ? "text-emerald-400" : l.diff < 0 ? "text-red-400" : ""}`}>
                    {l.diff === null ? dash : l.diff > 0 ? `+${l.diff}` : l.diff < 0 ? `−${-l.diff}` : 0}
                  </td>
                  <td className={td}>{dec(l.adr)}</td>
                  <td className={td}>{l.hsPct === null ? dash : `${Math.round(l.hsPct)}%`}</td>
                  <td className={`${td} ${mvp}`}>{n(l.mvps)}</td>
                </>
              )}
              {showDelta && (
                <td className={`${td} whitespace-nowrap pr-3`}>
                  {l.ratingAfter === null ? (
                    dash
                  ) : (
                    <>
                      <span className="text-zinc-400">{l.ratingAfter.toFixed(1).replace(".", ",")}</span>{" "}
                      <span className={l.ratingDelta! > 0 ? "text-emerald-400" : l.ratingDelta! < 0 ? "text-red-400" : "text-zinc-500"}>
                        ({signed(l.ratingDelta!, 1)})
                      </span>
                    </>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
