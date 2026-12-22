import Link from "next/link";
import { PosterPhoto } from "@/components/page-hero";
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
import type { AnyDb } from "@/lib/lobby-db";
import { roleLabel } from "@/lib/permissions";
import { patenteDe } from "@/lib/patentes-db";
import { PATENTES_VISIVEIS } from "@/lib/patentes";
import { matchAwards, playerProfile, RATING_FORM_WINDOW } from "@/lib/stats-db";
import { Dica, RatingBadge } from "@/components/rating-badge";
import { RATING_EXPLICACAO } from "@/lib/rating-faixas";
import { RatingChart } from "./rating-chart";
import { MatchHistoryTable } from "./match-history";
import { demoConfig, demosForMatches } from "@/lib/demos";
import { toRp } from "@/lib/balance";

const RECENTES = 5;

export const metadata = { title: "Jogador · RESENHA HUB" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const n1 = (x: number | null) => (x === null ? "–" : x.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const n2 = (x: number | null) => (x === null ? "–" : x.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function Stat({ label, value, hint, big }: { label: string; value: string; hint?: string; big?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 border-t-2 pt-2.5 ${big ? "border-amber-500" : "border-zinc-700"}`}>
      <div className="text-sm text-zinc-400">{label}</div>
      <div className={`numeral text-cream ${big ? "text-6xl sm:text-7xl" : "text-3xl"}`}>{value}</div>
      {hint && <div className="text-xs text-zinc-400">{hint}</div>}
    </div>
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
  const recentes = p.matches.slice(0, RECENTES);
  const demoCfg = demoConfig();
  const demos = demoCfg ? await demosForMatches(db, recentes.map((m) => m.serverMatchId)) : new Map();

  const winPct = p.played ? Math.round((p.wins / p.played) * 100) : null;
  const t = p.totals;
  const rating = awards.rating.get(p.id) ?? null;
  const mvpsPartida = awards.mvps.get(p.id) ?? 0;
  const mvpsEstimados = awards.mvpsEstimated.get(p.id) ?? 0;
  const hasStats = p.statMatches > 0;

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <section className="poster bleed">
        <PosterPhoto map="nuke" />
        {p.avatarUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={p.avatarUrl}
            alt=""
            aria-hidden
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-y-0 right-0 -z-10 h-full w-3/4 object-cover opacity-50 [mask-image:linear-gradient(to_left,black_15%,transparent_95%)] sm:w-1/2"
          />
        )}
        <span aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,rgb(11_9_7/0.88),rgb(11_9_7/0.35)_70%,transparent)] sm:bg-[linear-gradient(0deg,rgb(11_9_7/0.8),transparent_70%)]" />
        <div className="poster-body mx-auto flex w-full max-w-6xl flex-wrap items-end gap-x-6 gap-y-5 px-4 pb-14 sm:pb-16">
        <PlayerAvatar
          nickname={p.nickname}
          url={p.avatarUrl}
          className="size-24 rounded-sm! bg-amber-500 text-6xl text-zinc-950 sm:size-40 sm:text-8xl"
        />
        <div className="min-w-0 flex-1 basis-full sm:basis-40">
          <h1 className="poster-title mb-2">{p.nickname}</h1>
          <p className="text-zinc-200">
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
        <div className="flex w-full items-start justify-between gap-10 sm:w-auto sm:items-end sm:justify-end">
          {hasStats && (
            <div className="flex flex-col items-start text-left sm:items-center sm:text-center">
              <Dica
                conteudo={`Média do Rating das partidas válidas (completas, com metade dos rounds ou mais), pesada pelos rounds jogados. ${RATING_EXPLICACAO}`}
              >
                <span className="eyebrow text-zinc-300 underline decoration-dotted underline-offset-2">
                  {rating ? "Rating médio" : "Rating"}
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
                    {rating.matches} partida{rating.matches > 1 ? "s" : ""} válida{rating.matches > 1 ? "s" : ""}
                  </div>
                </>
              )}
            </div>
          )}
          <div className="text-right">
            <div className="eyebrow text-zinc-300">RP</div>
            <div className="numeral text-7xl text-amber-400 sm:text-8xl">{toRp(p.rating)}</div>
            {p.rating !== p.skillRating && (
              <div className="mt-1 text-xs text-zinc-500" title="RP de jogo menos o desconto do comprometimento">
                {toRp(p.skillRating)} − {toRp(p.skillRating) - toRp(p.rating)} compr.
              </div>
            )}
          </div>
        </div>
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

      <section className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4">
        <Stat big label="Partidas" value={String(p.played)} />
        <Stat big label="Vitórias" value={String(p.wins)} hint={winPct === null ? undefined : `${winPct}% de aproveitamento`} />
        <Stat big label="K/D" value={hasStats ? n2(t.kd) : "–"} hint={hasStats ? `${t.kills} abates · ${t.deaths} mortes` : undefined} />
        <Stat big label="ADR" value={hasStats ? n1(t.adr) : "–"} hint="dano por round" />
      </section>
      <section aria-label="Mais números" className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-5">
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

      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="section-title text-2xl">Partidas recentes</h2>
          {p.matches.length > RECENTES && (
            <Link href={`/jogadores/${p.id}/partidas`} className="text-right text-sm text-zinc-400 hover:text-amber-400">
              Histórico completo de partidas ›
            </Link>
          )}
        </div>
        {p.matches.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-800 px-4 py-8 text-center text-zinc-500">
            Nenhuma partida encerrada ainda.
          </p>
        ) : (
          <MatchHistoryTable
            matches={recentes}
            playerId={p.id}
            perMatch={awards.perMatch}
            situation={awards.situation}
            demos={demos}
            demoCfg={demoCfg}
          />
        )}
      </section>

      {!p.isTest && <CommitmentCard score={p.commitment.score} faltas={p.commitment.faltas} own={p.id === me.id} />}

      {!p.isTest && (
        <section className="flex flex-col gap-2">
          <h2 className="section-title text-2xl">Faceit e Premier</h2>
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
        <h2 className="section-title text-2xl">Conquistas</h2>
        <Achievements playerId={id} />
      </section>

    </div>
  );
}
