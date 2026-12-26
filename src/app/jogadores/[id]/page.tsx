import Link from "next/link";
import { AoVer } from "@/components/ao-ver";
import { PlayerAvatar } from "@/components/player-avatar";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Achievements } from "@/components/achievements";
import { CommitmentCard } from "@/components/commitment";
import { Empty, MoreLink, SectionHead, Stat, StatPanel } from "@/components/data";
import { ExternalRanksSection, ExternalRanksSkeleton } from "@/components/external-ranks";
import { Icon, SteamIcon } from "@/components/icons";
import { PatenteBadge } from "@/components/patente";
import { RoleTags } from "@/components/cs-roles";
import { RivalidadesSection } from "@/components/rivalidades";
import { buttonClass } from "@/components/ui";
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
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <section className="painel-destaque flex flex-wrap items-center gap-4 p-4 sm:gap-6 sm:p-6">
          <PlayerAvatar
            nickname={p.nickname}
            url={p.avatarUrl}
            className="chega size-16 bg-zinc-900 text-2xl text-zinc-100 ring-2 ring-amber-500 sm:size-20"
          />
          <div className="min-w-0 flex-1 basis-40">
            <h1 className="text-3xl leading-tight font-bold wrap-anywhere sm:text-titulo">{p.nickname}</h1>
            <p className="text-sm text-zinc-300">
              {roleLabel[p.role]}
              {p.isTest && ", jogador de teste"}
              {p.streak >= 2 && <span className="text-vitoria">, {p.streak} vitórias seguidas</span>}
              {p.streak <= -2 && <span className="text-derrota-hi">, {-p.streak} derrotas seguidas</span>}
            </p>
            {!p.isTest && pat && (
              <div className="mt-1">
                <PatenteBadge p={pat} mostrarPontos />
              </div>
            )}
            <RoleTags roles={p.roles} showEmpty className="mt-1 text-sm" />
            {!p.isTest && p.steamId64 && (
              <div className="mt-3">
                <a
                  href={`https://steamcommunity.com/profiles/${p.steamId64}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Abrir o perfil de ${p.nickname} na Steam (nova aba)`}
                  className={buttonClass("secundario", "sm")}
                >
                  <SteamIcon className="size-4" />
                  Steam
                  <Icon name="externo" className="size-3.5" />
                </a>
              </div>
            )}
          </div>
          <dl className="flex w-full items-start justify-between gap-6 border-t border-amber-500/20 pt-4 sm:w-auto sm:border-0 sm:pt-0 sm:text-right">
            {hasStats && (
              <div>
                <dt className="text-sm text-zinc-300">
                  <Dica
                    conteudo={`Média do Rating das partidas válidas (completas, com metade dos rounds ou mais), pesada pelos rounds jogados. ${RATING_EXPLICACAO}`}
                  >
                    <span className="underline decoration-dotted underline-offset-4">{rating ? "Rating médio" : "Rating"}</span>
                  </Dica>
                </dt>
                {rating ? (
                  <>
                    <dd className="mt-1">
                      <RatingBadge value={rating.avg} size="lg" />
                    </dd>
                    <dd className="mt-1 text-meta text-zinc-300">
                      {rating.matches} partida{rating.matches > 1 ? "s" : ""} válida{rating.matches > 1 ? "s" : ""}
                    </dd>
                  </>
                ) : (
                  <dd className="mt-1 max-w-40 text-meta text-zinc-300">sem partidas válidas ainda</dd>
                )}
              </div>
            )}
            <div className="ml-auto text-right">
              <dt className="text-sm text-zinc-300">RP</dt>
              <dd className="chega mt-1 origin-right font-display text-heroi leading-none font-bold text-amber-300 tabular-nums [animation-delay:100ms]">{toRp(p.rating)}</dd>
              {p.rating !== p.skillRating && (
                <dd className="mt-1 text-meta text-zinc-300" title="RP de jogo menos o desconto do comprometimento">
                  {toRp(p.skillRating)} − {toRp(p.skillRating) - toRp(p.rating)} compr.
                </dd>
              )}
            </div>
          </dl>
        </section>
        {p.id === me.id && (
          <p className="text-sm text-zinc-300">
            É assim que a galera vê o seu perfil.{" "}
            <Link href="/perfil" className="text-amber-300 underline underline-offset-4 hover:text-amber-200">
              Editar foto, nick, SteamID e funções
            </Link>
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <StatPanel className="stagger grid-cols-2 md:grid-cols-4">
          <Stat label="Vitórias" hint={`${p.wins} de ${p.played} ${p.played === 1 ? "partida" : "partidas"}`}>
            {winPct === null ? "–" : `${winPct}%`}
          </Stat>
          <Stat label="K/D" hint={hasStats ? `${t.kills} abates, ${t.deaths} mortes` : undefined}>
            {hasStats ? n2(t.kd) : "–"}
          </Stat>
          <Stat label="ADR" hint="dano por round">{hasStats ? n1(t.adr) : "–"}</Stat>
          <Stat label="HS%" hint="abates na cabeça">{hasStats ? `${n1(t.hsPct)}%` : "–"}</Stat>
          <Stat
            mini
            label="Forma recente"
            hint={
              rating
                ? rating.formMatches < RATING_FORM_WINDOW
                  ? `Rating de ${rating.formMatches} partida${rating.formMatches > 1 ? "s" : ""} válida${rating.formMatches > 1 ? "s" : ""}`
                  : `Rating das últimas ${RATING_FORM_WINDOW} válidas`
                : "sem partidas válidas"
            }
          >
            {rating ? n2(rating.form) : "–"}
          </Stat>
          <Stat
            mini
            label="MVP da partida"
            hint={mvpsEstimados ? `+${mvpsEstimados} estimado${mvpsEstimados > 1 ? "s" : ""}, fora da contagem` : "vezes com o maior Rating"}
          >
            {hasStats ? mvpsPartida : "–"}
          </Stat>
          <Stat mini label="Assistências">{hasStats ? t.assists : "–"}</Stat>
          <Stat mini label="Rounds">{hasStats ? t.rounds : "–"}</Stat>
        </StatPanel>
        {p.played > 0 && p.statMatches < p.played && (
          <p className="text-meta text-zinc-400">
            Rating, K/D, ADR, HS% e MVPs vêm do servidor: contam {p.statMatches} de {p.played} partidas (as outras tiveram o placar lançado à mão).
          </p>
        )}
      </div>

      <section className="flex flex-col gap-2">
        <SectionHead title="Partidas recentes">
          {p.matches.length > RECENTES && <MoreLink href={`/jogadores/${p.id}/partidas`}>Histórico completo</MoreLink>}
        </SectionHead>
        {p.matches.length === 0 ? (
          <Empty>Nenhuma partida encerrada ainda.</Empty>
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

      <div className={`grid items-start gap-8 md:gap-4 ${p.isTest ? "" : "md:grid-cols-2"}`}>
        {!p.isTest && <CommitmentCard score={p.commitment.score} faltas={p.commitment.faltas} own={p.id === me.id} />}
        <section className="flex min-w-0 flex-col gap-3">
          <h2 className="section-title text-xl">Evolução do RP</h2>
          <div className="painel p-4">
            <AoVer>
              <RatingChart points={p.ratingSeries.map((x) => toRp(x.rating))} />
            </AoVer>
          </div>
        </section>
      </div>

      {!p.isTest && (
        <section className="flex flex-col gap-3">
          <h2 className="section-title text-xl">Faceit e Premier</h2>
          <Suspense fallback={<ExternalRanksSkeleton />}>
            <ExternalRanksSection steamId={p.steamId64} own={p.id === me.id} />
          </Suspense>
        </section>
      )}

      {!p.isTest && <RivalidadesSection playerId={p.id} />}

      <section className="flex flex-col gap-2">
        <h2 className="section-title text-xl">Conquistas</h2>
        <Achievements playerId={id} />
      </section>
    </div>
  );
}
