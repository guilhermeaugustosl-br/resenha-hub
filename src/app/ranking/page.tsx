import Link from "next/link";
import { PlayerAvatar } from "@/components/player-avatar";
import { COMMITMENT, commitmentColor } from "@/lib/commitment";
import { PatenteBadge } from "@/components/patente";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { patentes } from "@/lib/patentes-db";
import { PATENTES_VISIVEIS } from "@/lib/patentes";
import { ranking } from "@/lib/ranking-db";
import { MIN_MATCHES_FOR_AVERAGES, pickHighlights } from "@/lib/stats";
import { matchAwards, RATING_MIN_MATCHES, statsByPlayer } from "@/lib/stats-db";
import { CELL, CHIP_ROW, ChipLink, Dash, Disclosure, Empty, MoreLink, MY_ROW, SectionHead, StatPanel, TableBox } from "@/components/data";
import { PageHeader } from "@/components/page-header";
import { Dica, RatingBadge } from "@/components/rating-badge";
import { RATING_EXPLICACAO } from "@/lib/rating-faixas";
import { toRp } from "@/lib/balance";

export const metadata = { title: "Ranking · RESENHA HUB" };

const n1 = (x: number | null | undefined) =>
  x == null ? "–" : x.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const n2 = (x: number | null | undefined) =>
  x == null ? "–" : x.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Ordens do ranking (?ordem=). Médias (HS, K/D, ADR) exigem partidas mínimas com stats. */
const ORDENS = {
  rp: { label: "RP", average: false },
  jogos: { label: "Jogos", average: false },
  vitorias: { label: "Vitórias", average: false },
  rating: { label: "Rating", average: true },
  hs: { label: "HS%", average: true },
  mvp: { label: "MVP", average: false },
  kd: { label: "K/D", average: true },
  adr: { label: "ADR", average: true },
} as const;
type Ordem = keyof typeof ORDENS;

export default async function RankingPage({ searchParams }: { searchParams: Promise<{ ordem?: string }> }) {
  const me = await requirePlayer();
  const db = getDb() as AnyDb;
  const pedida = (await searchParams).ordem;
  const ordem: Ordem = pedida && Object.hasOwn(ORDENS, pedida) ? (pedida as Ordem) : "rp";
  const [rankRows, stats, awards, pats] = await Promise.all([
    ranking(db),
    statsByPlayer(db),
    matchAwards(db),
    PATENTES_VISIVEIS ? patentes(db) : [],
  ]);
  const mvpCounts = awards.mvps;
  /** Rating médio só de quem é elegível (RATING_MIN_MATCHES partidas válidas). */
  const ratingMedio = (id: string) => {
    const x = awards.rating.get(id);
    return x?.eligible ? x.avg : null;
  };
  const patById = new Map(pats.map((x) => [x.id, x.patente]));
  const highlights = pickHighlights(
    rankRows.map((r) => {
      const s = stats.get(r.id);
      return {
        id: r.id,
        nickname: r.nickname,
        wins: r.wins,
        matchMvps: mvpCounts.get(r.id) ?? 0,
        avgRating: ratingMedio(r.id),
        rp: r.rating,
        tieRating: awards.rating.get(r.id)?.avg ?? null,
        statMatches: s?.statMatches ?? 0,
        totals: s?.totals ?? { kills: 0, deaths: 0, assists: 0, damage: 0, headshotKills: 0, rounds: 0, mvps: 0, kd: null, adr: null, hsPct: null },
      };
    }),
  );

  // Valor de cada jogador na ordem escolhida; null = sem partidas suficientes (vai para o fim).
  const valor = (r: (typeof rankRows)[number]): number | null => {
    const t = stats.get(r.id);
    const ok = (t?.statMatches ?? 0) >= MIN_MATCHES_FOR_AVERAGES;
    switch (ordem) {
      case "rp":
        return r.rating;
      case "jogos":
        return r.played;
      case "vitorias":
        return r.wins;
      case "mvp":
        return mvpCounts.get(r.id) ?? 0;
      case "rating": {
        // Ordem pelo valor, com 5 partidas válidas ou não.
        return awards.rating.get(r.id)?.avg ?? null;
      }
      case "hs":
        return ok ? (t?.totals.hsPct ?? null) : null;
      case "kd":
        return ok ? (t?.totals.kd ?? null) : null;
      case "adr":
        return ok ? (t?.totals.adr ?? null) : null;
    }
  };
  // RankRow já vem por RP; a ordem nova desempata por RP (sort estável).
  // Empate em qualquer coluna: maior RP, depois maior Rating (mesmo provisório).
  const desempate = (a: (typeof rankRows)[number], b: (typeof rankRows)[number]) =>
    b.rating - a.rating || (awards.rating.get(b.id)?.avg ?? -1) - (awards.rating.get(a.id)?.avg ?? -1);
  const rows =
    ordem === "rp"
      ? [...rankRows].sort((a, b) => desempate(a, b) || b.wins - a.wins)
      : [...rankRows].sort((a, b) => {
          const va = valor(a);
          const vb = valor(b);
          if (va === null || vb === null) return va === vb ? desempate(a, b) : va === null ? 1 : -1;
          return vb - va || desempate(a, b);
        });
  const mostrar = (r: (typeof rankRows)[number]): string => {
    const v = valor(r);
    if (v === null) return "–";
    if (ordem === "rating") return n2(awards.rating.get(r.id)!.avg);
    if (ordem === "rp") return String(toRp(v));
    if (ordem === "hs") return `${n1(v)}%`;
    if (ordem === "kd") return n2(v);
    if (ordem === "adr") return n1(v);
    return String(v);
  };
  // No celular a tabela mostra posição, jogador, o número da ordem escolhida (Rating, na ordem por RP) e o RP.
  const noCelular: Ordem = ordem === "rp" ? "rating" : ordem;
  const col = (o: Ordem) => `${o === noCelular ? "" : "max-md:hidden"} ${o === ordem ? "text-amber-300" : ""}`;
  const sort = (o: Ordem) => (o === ordem ? ("descending" as const) : undefined);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Ranking">
        Quem manda na Resenha. Vitória vale +30 RP e derrota −25, ajustados pelo seu Rating na partida. Toque no
        nick para ver o perfil.
      </PageHeader>

      {rows.length >= 3 && (
        <section aria-label="Pódio" className="grid grid-cols-[1fr_1.12fr_1fr] items-end gap-2 sm:gap-4">
          {[1, 0, 2].map((i) => {
            const r = rows[i];
            const first = i === 0;
            return (
              <Link
                key={r.id}
                href={`/jogadores/${r.id}`}
                // Do 3º ao 1º: o campeão chega por último.
                style={{ animationDelay: `${(2 - i) * 60}ms` }}
                className={`sobe flex min-w-0 flex-col items-center gap-2 px-2 text-center sm:px-3 ${
                  first ? "painel-destaque pt-6 pb-4 sm:pt-8 sm:pb-6" : "painel py-4 hover:border-linha-campo"
                }`}
              >
                <span className={`font-display text-2xl leading-none font-bold ${first ? "text-amber-300" : "text-zinc-300"}`}>
                  {i + 1}º
                </span>
                <PlayerAvatar
                  nickname={r.nickname}
                  url={r.avatarUrl}
                  className={
                    first
                      ? "chega size-16 bg-zinc-900 text-2xl text-zinc-100 ring-2 ring-amber-500 [animation-delay:140ms] sm:size-18"
                      : "size-10 bg-zinc-900 text-base text-zinc-100 ring-1 ring-linha-campo"
                  }
                />
                <span className={`w-full truncate font-display text-lg leading-tight font-bold ${r.id === me.id ? "text-amber-300" : "text-zinc-100"}`}>
                  {r.nickname}
                </span>
                <span className={`font-display text-2xl leading-none font-bold tabular-nums ${first ? "text-amber-300" : "text-zinc-100"}`}>
                  {mostrar(r)}
                  <span className="mt-1 block font-sans text-meta font-normal text-zinc-300">{ORDENS[ordem].label}</span>
                </span>
              </Link>
            );
          })}
        </section>
      )}

      {rows.length === 0 ? (
        <Empty>Ninguém jogou ainda. O ranking aparece depois da primeira partida encerrada.</Empty>
      ) : (
        <div className="flex flex-col gap-3">
          <nav aria-label="Ordenar ranking por" className={CHIP_ROW}>
            {(Object.keys(ORDENS) as Ordem[]).map((o) => (
              <ChipLink key={o} href={o === "rp" ? "/ranking" : `/ranking?ordem=${o}`} active={ordem === o}>
                {ORDENS[o].label}
              </ChipLink>
            ))}
          </nav>
          <TableBox>
            <table className="tabela">
              <thead>
                <tr>
                  <th className="w-px text-left">
                    <span className="md:hidden">Pos.</span>
                    <span className="max-md:hidden">Posição</span>
                  </th>
                  <th className="text-left">Jogador</th>
                  <th aria-sort={sort("rp")} className={`max-md:hidden ${ordem === "rp" ? "text-amber-300" : ""}`}>RP</th>
                  <th aria-sort={sort("jogos")} className={col("jogos")}>Jogos</th>
                  <th aria-sort={sort("vitorias")} className={col("vitorias")}>Vitórias</th>
                  <th className="max-md:hidden">Derrotas</th>
                  <th aria-sort={sort("rating")} className={col("rating")}>
                    <Dica conteudo={`Rating médio das partidas. ${RATING_EXPLICACAO}`}>
                      <span className="underline decoration-dotted underline-offset-2">Rating</span>
                    </Dica>
                  </th>
                  <th aria-sort={sort("hs")} className={col("hs")}>HS%</th>
                  <th aria-sort={sort("mvp")} className={col("mvp")} title="Vezes que foi o MVP da partida">MVP</th>
                  <th aria-sort={sort("kd")} className={col("kd")}>K/D</th>
                  <th aria-sort={sort("adr")} className={col("adr")}>ADR</th>
                  <th className="pr-4 max-md:hidden" title="Nível de Comprometimento">Compr.</th>
                  <th className={`md:hidden ${ordem === "rp" ? "text-amber-300" : ""}`}>RP</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const s = stats.get(r.id);
                  const mine = r.id === me.id;
                  const x = awards.rating.get(r.id);
                  return (
                    <tr key={r.id} className={mine ? MY_ROW : ""}>
                      <td className="text-left font-display text-lg font-bold text-zinc-100">{i + 1}º</td>
                      <td className="relative h-14 w-full max-w-0 text-left md:h-12">
                        <div className="flex items-center gap-2">
                          <PlayerAvatar
                            nickname={r.nickname}
                            url={r.avatarUrl}
                            className={`size-9 text-sm md:size-7 ${mine ? "bg-amber-500 text-zinc-950" : "bg-zinc-900 text-zinc-100 ring-1 ring-linha-campo"}`}
                          />
                          <div className="min-w-0 leading-snug">
                            {/* O link cobre a célula inteira: alvo de toque de 56 px no celular. */}
                            <Link
                              href={`/jogadores/${r.id}`}
                              className={`block truncate text-base font-medium after:absolute after:inset-0 hover:underline md:text-sm ${mine ? "text-amber-300" : "text-zinc-100"}`}
                            >
                              {r.nickname}
                            </Link>
                            <span className="block truncate text-meta text-zinc-400 md:hidden">
                              {r.played} {r.played === 1 ? "jogo" : "jogos"}, {r.wins}V {r.played - r.wins}D
                              {r.commitment < COMMITMENT.max && `, compr. ${r.commitment}`}
                            </span>
                            {patById.get(r.id) && (
                              <div className="mt-0.5 origin-left scale-90">
                                <PatenteBadge p={patById.get(r.id)!} />
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="font-display text-lg font-bold text-amber-300 max-md:hidden">{toRp(r.rating)}</td>
                      <td className={col("jogos")}>{r.played}</td>
                      <td className={col("vitorias")}>
                        {r.wins}{" "}
                        <span className="text-meta text-zinc-400 max-md:hidden">
                          {Math.round((r.wins / r.played) * 100)}%
                        </span>
                      </td>
                      <td className="max-md:hidden">{r.played - r.wins}</td>
                      <td className={col("rating")}>{x ? <RatingBadge value={x.avg} /> : <Dash />}</td>
                      <td className={col("hs")}>{s?.totals.hsPct == null ? <Dash /> : `${n1(s.totals.hsPct)}%`}</td>
                      <td className={col("mvp")}>{mvpCounts.get(r.id) ?? 0}</td>
                      <td className={col("kd")}>{n2(s?.totals.kd)}</td>
                      <td className={col("adr")}>{n1(s?.totals.adr)}</td>
                      <td className={`pr-4 max-md:hidden ${r.commitment < COMMITMENT.max ? commitmentColor(r.commitment) : ""}`}>
                        {r.commitment}
                      </td>
                      <td className="font-display text-lg font-bold text-amber-300 md:hidden">{toRp(r.rating)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableBox>
          {ORDENS[ordem].average && ordem !== "rating" && (
            <p className="text-meta text-zinc-400">
              Quem tem menos de {MIN_MATCHES_FOR_AVERAGES} partidas com stats fica no fim.
            </p>
          )}
        </div>
      )}

      {highlights.length > 0 && (
        <section aria-label="Destaques" className="flex flex-col gap-3">
          <SectionHead title="Destaques" />
          <StatPanel className="grid-cols-1 sm:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))]">
            {highlights.map((h) => (
              <div
                key={h.key}
                className={`${CELL} relative grid grid-cols-[1fr_auto] items-center gap-x-3 px-4 py-2 hover:bg-superficie-alta max-sm:min-h-14 sm:grid-cols-1 sm:content-start sm:px-3 sm:py-4`}
              >
                <dt className="text-meta text-zinc-400">{h.label}</dt>
                <dd className="min-w-0 max-sm:row-start-2">
                  <Link
                    href={`/jogadores/${h.playerId}`}
                    className="block truncate text-sm font-medium text-zinc-100 after:absolute after:inset-0"
                  >
                    {h.nickname}
                  </Link>
                </dd>
                <dd className="font-display text-2xl leading-tight font-bold text-zinc-100 tabular-nums max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1 sm:mt-2">
                  {h.value}
                </dd>
              </div>
            ))}
          </StatPanel>
        </section>
      )}

      {rows.length > 0 && (
        <Disclosure title="Como o RP e o Rating são calculados">
          <div className="flex max-w-prose flex-col gap-3">
            <p>
              <b className="text-zinc-100">RP:</b> todos começam com 1000. Vitória vale +30 e derrota −25, ajustados pelo
              Rating da partida (vitória de +10 a +50, derrota de −35 a −15).
            </p>
            <p>
              <b className="text-zinc-100">Rating:</b> média do Rating das últimas 20 partidas válidas, pesada pelos rounds
              (1,00 é a média). Só conta para quem jogou pelo menos metade dos rounds.
            </p>
            <p>
              <b className="text-zinc-100">MVP:</b> vezes que foi o MVP da partida (maior Rating), só nas partidas completas.
            </p>
            <p>
              <b className="text-zinc-100">Destaques:</b> K/D, ADR e HS% valem para quem tem {MIN_MATCHES_FOR_AVERAGES}+
              partidas com stats do servidor; o Rating, para quem tem {RATING_MIN_MATCHES}+ partidas válidas.
            </p>
            <p>
              O RP já desconta o Nível de Comprometimento: cada falta no check-in tira {COMMITMENT.noShow} pontos e cada
              abandono {COMMITMENT.abandon}; cada partida jogada até o fim devolve {COMMITMENT.recoverPerMatch}.
            </p>
          </div>
          <MoreLink href="/ajuda#comprometimento">Como funciona</MoreLink>
        </Disclosure>
      )}
    </div>
  );
}
