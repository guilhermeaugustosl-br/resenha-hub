import { estimatedReason } from "@/lib/history";
import Link from "next/link";
import { PlayerAvatar } from "@/components/player-avatar";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Achievements } from "@/components/achievements";
import { CommitmentCard } from "@/components/commitment";
import { ExternalRanksSection, ExternalRanksSkeleton } from "@/components/external-ranks";
import { PatenteBadge } from "@/components/patente";
import { RoleTags } from "@/components/cs-roles";
import { RivalidadesSection } from "@/components/rivalidades";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { dateTimeBR, formatLabel } from "@/lib/format";
import type { AnyDb } from "@/lib/lobby-db";
import { roleLabel } from "@/lib/permissions";
import type { StatTotals } from "@/lib/stats";
import { patenteDe } from "@/lib/patentes-db";
import { PATENTES_VISIVEIS } from "@/lib/patentes";
import { matchAwards, playerProfile, RATING_FORM_WINDOW, RATING_MIN_MATCHES, RATING_WINDOW } from "@/lib/stats-db";
import { Dica, RatingBadge } from "@/components/rating-badge";
import { faixaRating, RATING_EXPLICACAO } from "@/lib/rating-faixas";
import { RatingChart } from "./rating-chart";
import { toRp } from "@/lib/balance";

export const metadata = { title: "Jogador · RESENHA HUB" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const n1 = (x: number | null) => (x === null ? "–" : x.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const n2 = (x: number | null) => (x === null ? "–" : x.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="surface px-3 py-2.5">
      <div className="eyebrow text-zinc-500">{label}</div>
      <div className="font-display text-2xl leading-tight font-bold tabular-nums text-cream">{value}</div>
      {hint && <div className="text-xs text-zinc-500">{hint}</div>}
    </div>
  );
}

function MatchLine({ s }: { s: StatTotals }) {
  return (
    <span className="tabular-nums">
      K/D {n2(s.kd)} ({s.kills}/{s.deaths}) · ADR {n1(s.adr)} · HS {n1(s.hsPct)}%
      {s.mvps > 0 && ` · ${s.mvps} MVP`}
    </span>
  );
}

export default async function PlayerPage({ params }: PageProps<"/jogadores/[id]">) {
  const me = await requirePlayer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const db = getDb() as AnyDb;
  const [p, pat, awards] = await Promise.all([
    playerProfile(db, id),
    PATENTES_VISIVEIS ? patenteDe(db, id) : null,
    matchAwards(db, { playerId: id }),
  ]);
  if (!p) notFound();

  const winPct = p.played ? Math.round((p.wins / p.played) * 100) : null;
  const t = p.totals;
  const rating = awards.rating.get(p.id) ?? null;
  const mvpsPartida = awards.mvps.get(p.id) ?? 0;
  const mvpsEstimados = awards.mvpsEstimated.get(p.id) ?? 0;
  const hasStats = p.statMatches > 0;

  return (
    <div className="flex flex-col gap-5">
      <section className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-amber-500/30 bg-[radial-gradient(120%_140%_at_100%_0%,rgb(232_159_26/0.2),transparent_55%),linear-gradient(180deg,#1d1710,#110e0a)] p-4 sm:p-6">
        <PlayerAvatar
          nickname={p.nickname}
          url={p.avatarUrl}
          className="size-16 bg-amber-500 text-3xl text-zinc-950 ring-4 ring-amber-500/25 sm:size-20 sm:text-4xl"
        />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-3xl font-bold sm:text-4xl">{p.nickname}</h1>
          <p className="text-sm text-zinc-400">
            {roleLabel[p.role]}
            {p.isTest && " · jogador de teste"}
            {p.streak >= 2 && <span className="text-emerald-400"> · {p.streak} vitórias seguidas</span>}
            {p.streak <= -2 && <span className="text-red-400"> · {-p.streak} derrotas seguidas</span>}
          </p>
          {!p.isTest && pat && (
            <div className="mt-1">
              <PatenteBadge p={pat} mostrarPontos />
            </div>
          )}
          <div className="mt-1 text-sm">
            <RoleTags roles={p.roles} showEmpty className="text-sm" />
          </div>
        </div>
        {hasStats && (
          <div className="flex flex-col items-center text-center">
            <Dica
              conteudo={`Média do Rating das últimas ${RATING_WINDOW} partidas válidas (completas, com metade dos rounds ou mais), pesada pelos rounds jogados. Entra no ranking com ${RATING_MIN_MATCHES} partidas válidas. ${RATING_EXPLICACAO}`}
            >
              <span className="eyebrow text-zinc-500 underline decoration-dotted underline-offset-2">
                {!rating ? "Rating" : rating.eligible ? "Rating médio" : "Rating provisório"}
              </span>
            </Dica>
            {!rating ? (
              <div className="mt-1 max-w-40 text-xs text-zinc-400">Rating: sem partidas válidas ainda</div>
            ) : (
              <>
                <div className="mt-1">
                  <RatingBadge value={rating.avg} size="lg" />
                </div>
                <div className="mt-1 text-xs text-zinc-400">
                  {rating.eligible
                    ? `últimas ${rating.matches} partidas (máx. ${RATING_WINDOW}) · Elegível`
                    : `Partidas consideradas: ${rating.valid} de ${RATING_MIN_MATCHES} · Ainda não elegível para o ranking`}
                </div>
              </>
            )}
          </div>
        )}
        <div className="text-right">
          <div className="eyebrow text-zinc-500">RP</div>
          <div className="font-display text-4xl leading-none font-bold tabular-nums text-amber-400">{toRp(p.rating)}</div>
          {p.rating !== p.skillRating && (
            <div className="mt-1 text-xs text-zinc-500" title="RP de jogo menos o desconto do comprometimento">
              {toRp(p.skillRating)} − {toRp(p.skillRating) - toRp(p.rating)} compr.
            </div>
          )}
        </div>
      </section>

      {p.id === me.id && (
        <p className="text-xs text-zinc-500">
          É assim que a galera vê o seu perfil.{" "}
          <Link href="/perfil" className="text-amber-400 underline">
            Editar foto, nick, SteamID e funções
          </Link>
        </p>
      )}

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Partidas" value={String(p.played)} />
        <Stat label="Vitórias" value={String(p.wins)} hint={winPct === null ? undefined : `${winPct}% de aproveitamento`} />
        <Stat label="K/D" value={hasStats ? n2(t.kd) : "–"} hint={hasStats ? `${t.kills} abates · ${t.deaths} mortes` : undefined} />
        <Stat label="ADR" value={hasStats ? n1(t.adr) : "–"} hint="dano por round" />
        <Stat label="HS%" value={hasStats ? `${n1(t.hsPct)}%` : "–"} hint="abates na cabeça" />
        <Stat label="MVP da partida" value={hasStats ? String(mvpsPartida) : "–"} hint={mvpsEstimados ? `+${mvpsEstimados} estimado${mvpsEstimados > 1 ? "s" : ""} (fora da contagem oficial)` : "vezes com o maior Rating"} />
        <Stat
          label="Forma recente"
          value={rating ? rating.form.toFixed(2).replace(".", ",") : "–"}
          hint={
            rating
              ? rating.formMatches < RATING_FORM_WINDOW
                ? `Rating de ${rating.formMatches} partida${rating.formMatches > 1 ? "s" : ""} válida${rating.formMatches > 1 ? "s" : ""}`
                : `Rating das últimas ${RATING_FORM_WINDOW} válidas`
              : "sem partidas válidas"
          }
        />
        <Stat label="Assistências" value={hasStats ? String(t.assists) : "–"} />
        <Stat label="Rounds" value={hasStats ? String(t.rounds) : "–"} />
      </section>
      {p.played > 0 && p.statMatches < p.played && (
        <p className="-mt-3 text-xs text-zinc-500">
          Rating, K/D, ADR, HS% e MVPs vêm do servidor: contam {p.statMatches} de {p.played} partidas (as outras tiveram o placar lançado à mão).
        </p>
      )}

      {!p.isTest && <CommitmentCard score={p.commitment.score} faltas={p.commitment.faltas} own={p.id === me.id} />}

      {!p.isTest && (
        <section className="flex flex-col gap-2">
          <h2 className="section-title">Faceit e Premier</h2>
          <Suspense fallback={<ExternalRanksSkeleton />}>
            <ExternalRanksSection steamId={p.steamId64} own={p.id === me.id} />
          </Suspense>
        </section>
      )}

      <section className="surface p-4">
        <h2 className="section-title mb-2">Evolução do RP</h2>
        <RatingChart points={p.ratingSeries.map((x) => toRp(x.rating))} />
      </section>

      {!p.isTest && <RivalidadesSection playerId={p.id} />}

      <section className="flex flex-col gap-2">
        <h2 className="section-title">Conquistas</h2>
        <Achievements playerId={id} />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="section-title">Últimas partidas</h2>
        {p.matches.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-800 px-4 py-8 text-center text-zinc-500">
            Nenhuma partida encerrada ainda.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {p.matches.slice(0, 20).map((m) => {
              const delta = m.ratingAfter === null ? null : toRp(m.ratingAfter) - toRp(m.ratingBefore);
              return (
                <li key={m.matchId}>
                  <Link
                    href={`/partidas/${m.matchId}`}
                    className={`block rounded-lg border-l-4 bg-zinc-900/60 px-3 py-2 hover:bg-zinc-900 ${m.won ? "border-emerald-500" : "border-red-500"}`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className={`font-semibold ${m.won ? "text-emerald-400" : "text-red-400"}`}>
                        {m.won ? "Vitória" : "Derrota"}
                        <span className="ml-2 text-xs font-normal text-zinc-500">{formatLabel[m.format]}</span>
                      </span>
                      {delta !== null && (
                        <span className={`text-sm tabular-nums ${delta >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                          {delta > 0 ? "+" : delta < 0 ? "−" : "±"}{Math.abs(delta)} RP
                        </span>
                      )}
                    </div>
                    <div className="text-sm text-zinc-300">
                      {m.maps.length
                        ? m.maps.map((x) => `${x.name} ${x.scoreMine ?? "?"}–${x.scoreTheirs ?? "?"}`).join(" · ")
                        : "Sem placar dos mapas"}
                    </div>
                    <div className="text-xs text-zinc-500">
                      {(() => {
                        const r = awards.perMatch.get(m.matchId)?.get(p.id);
                        return r === undefined ? null : (
                          <>
                            <span className={`font-semibold tabular-nums ${faixaRating(r).texto}`}>
                              Rating {r.toFixed(2).replace(".", ",")}
                              {(() => {
                                const sit = awards.situation.get(m.matchId) ?? null;
                                const why = sit && sit !== "completa" ? estimatedReason(sit, false) : null;
                                return why && <span title={why} className="text-zinc-400">*</span>;
                              })()}
                            </span>
                            {" · "}
                          </>
                        );
                      })()}
                      {m.stats ? <MatchLine s={m.stats} /> : "Sem stats do servidor"}
                      {m.finishedAt && <> · {dateTimeBR.format(m.finishedAt)}</>}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {p.matches.some((m) => {
          const sit = awards.situation.get(m.matchId);
          return sit && sit !== "completa";
        }) && (
          <p className="text-xs text-zinc-500">
            * Rating estimado: partida sem detalhamento completo de multi-kills, encerrada antes do fim normal ou
            sem as stats finais do servidor. Não conta como MVP oficial.
          </p>
        )}
      </section>
    </div>
  );
}
