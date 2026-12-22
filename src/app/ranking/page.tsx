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
        // Elegíveis primeiro; depois os provisórios (menos de 5 válidas), também pelo valor.
        const x = awards.rating.get(r.id);
        return !x ? null : x.eligible ? 1000 + x.avg : x.avg;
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
  // Todas as colunas aparecem sempre (no celular a tabela rola de lado); a da ordem escolhida fica destacada.
  const col = (o: Ordem) => (ordem === o ? "text-amber-400" : "");

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="eyebrow text-amber-500">Quem manda na Resenha</p>
        <h1 className="text-4xl font-bold">Ranking</h1>
        <p className="text-sm text-zinc-400">
          O RP sobe com vitórias (vale mais ganhar de time forte) e fica mais
          confiável a cada partida. Toque no nick para ver o perfil.
        </p>
      </div>
      {rows.length > 0 && (
        <nav aria-label="Ordenar ranking por" className="flex flex-wrap items-center gap-1.5 text-sm">
          <span className="mr-1 text-xs text-zinc-500">Ordenar por</span>
          {(Object.keys(ORDENS) as Ordem[]).map((o) => (
            <Link
              key={o}
              href={o === "rp" ? "/ranking" : `/ranking?ordem=${o}`}
              aria-current={ordem === o ? "page" : undefined}
              className={`rounded-full border px-3 py-1 transition-colors ${
                ordem === o
                  ? "border-amber-500 bg-amber-500/15 text-amber-400"
                  : "border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-cream"
              }`}
            >
              {ORDENS[o].label}
            </Link>
          ))}
        </nav>
      )}
      {rows.length >= 3 && (
        <section aria-label="Pódio" className="grid grid-cols-3 items-end gap-2 sm:gap-3">
          {[1, 0, 2].map((i) => {
            const r = rows[i];
            const first = i === 0;
            return (
              <Link
                key={r.id}
                href={`/jogadores/${r.id}`}
                className={`group relative flex flex-col items-center gap-1 overflow-hidden rounded-xl border px-2 text-center transition-colors ${
                  first
                    ? "border-amber-500/70 bg-gradient-to-b from-amber-500/25 to-zinc-900 pt-4 pb-5 shadow-[0_0_40px_-15px_rgb(232_159_26/0.8)]"
                    : "surface pt-3 pb-4 hover:border-amber-500/50"
                }`}
              >
                <span
                  className={`font-display font-bold ${first ? "text-4xl text-amber-400" : "text-2xl text-zinc-400"}`}
                >
                  {i + 1}º
                </span>
                <PlayerAvatar
                  nickname={r.nickname}
                  url={r.avatarUrl}
                  className={
                    first
                      ? "size-14 bg-amber-500 text-2xl text-zinc-950 ring-4 ring-amber-500/30"
                      : "size-11 bg-zinc-800 text-lg text-cream ring-2 ring-zinc-700"
                  }
                />
                <span className={`w-full truncate font-semibold ${r.id === me.id ? "text-amber-400" : "text-cream"}`}>
                  {r.nickname}
                </span>
                <span className="font-display text-lg leading-none font-bold tabular-nums text-zinc-200">
                  {mostrar(r)}
                  {ordem !== "rp" && (
                    <span className="ml-1 text-xs font-normal text-zinc-500">
                      {ORDENS[ordem].label}
                      {ordem === "rating" && awards.rating.get(r.id)?.eligible === false && " provisório"}
                    </span>
                  )}
                </span>
              </Link>
            );
          })}
        </section>
      )}
      {highlights.length > 0 && (
        <section aria-label="Destaques">
          <ul className="stagger grid grid-cols-2 gap-2 sm:grid-cols-3">
            {highlights.map((h) => (
              <li key={h.key}>
                <Link
                  href={`/jogadores/${h.playerId}`}
                  className="block surface lift px-3 py-2 hover:border-amber-500"
                >
                  <div className="eyebrow text-amber-500">{h.label}</div>
                  <div className="truncate font-display text-lg font-bold uppercase text-cream">{h.nickname}</div>
                  <div className="text-sm tabular-nums text-zinc-400">{h.value}</div>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-zinc-500">
            K/D, ADR e HS% valem para quem tem {MIN_MATCHES_FOR_AVERAGES}+ partidas com stats do servidor; o Rating, para quem tem {RATING_MIN_MATCHES}+ partidas válidas.
          </p>
        </section>
      )}
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-800 px-4 py-8 text-center text-zinc-500">
          Ninguém jogou ainda. O ranking aparece depois da primeira partida
          encerrada.
        </p>
      ) : (
        <div className="overflow-x-auto surface">
          <table className="w-full text-sm whitespace-nowrap">
            <thead className="bg-zinc-900 text-left font-display text-xs uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-3 py-2 font-normal">#</th>
                <th className="w-full px-3 py-2 font-normal">Jogador</th>
                <th className={`px-3 py-2 text-right font-normal ${col("rp")}`}>RP</th>
                <th className={`px-3 py-2 text-right font-normal ${col("jogos")}`}>Jogos</th>
                <th className={`px-3 py-2 text-right font-normal ${col("vitorias")}`}><span className="sm:hidden">Vit.</span><span className="hidden sm:inline">Vitórias</span></th>
                <th className="px-3 py-2 text-right font-normal"><span className="sm:hidden">Der.</span><span className="hidden sm:inline">Derrotas</span></th>
                <th className={`px-3 py-2 text-right font-normal ${col("rating")}`}>
                  <Dica conteudo={`Rating médio das partidas. ${RATING_EXPLICACAO}`}>
                    <span className="underline decoration-dotted underline-offset-2">Rating</span>
                  </Dica>
                </th>
                <th className={`px-3 py-2 text-right font-normal ${col("hs")}`}>HS%</th>
                <th className={`px-3 py-2 text-right font-normal ${col("mvp")}`} title="Vezes que foi o MVP da partida">MVP</th>
                <th className={`px-3 py-2 text-right font-normal ${col("kd")}`}>K/D</th>
                <th className={`px-3 py-2 text-right font-normal ${col("adr")}`}>ADR</th>
                <th className="px-3 py-2 text-right font-normal" title="Nível de Comprometimento">
                  Compr.
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const s = stats.get(r.id);
                return (
                  <tr
                    key={r.id}
                    className={`border-t border-zinc-800 ${r.id === me.id ? "bg-amber-500/10" : ""}`}
                  >
                    <td className={`px-3 py-2.5 font-display text-base font-bold tabular-nums ${i < 3 ? "text-amber-400" : "text-zinc-500"}`}>
                      {i + 1}
                    </td>
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-2">
                        <PlayerAvatar nickname={r.nickname} url={r.avatarUrl} className="size-6 bg-zinc-800 text-xs text-cream" />
                        <Link
                          href={`/jogadores/${r.id}`}
                          className={`hover:underline ${r.id === me.id ? "font-semibold text-amber-400" : ""}`}
                        >
                          {r.nickname}
                        </Link>
                      </span>
                      {patById.get(r.id) && (
                        <div className="mt-0.5 origin-left scale-90">
                          <PatenteBadge p={patById.get(r.id)!} />
                        </div>
                      )}
                    </td>
                    <td className={`px-3 py-2 text-right font-display text-base font-bold tabular-nums ${ordem === "rp" ? "text-amber-400" : "text-cream"}`}>
                      {toRp(r.rating)}
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums ${col("jogos")}`}>
                      {r.played}
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums ${col("vitorias")}`}>
                      {r.wins}{" "}
                      <span className="hidden text-zinc-500 sm:inline">
                        ({Math.round((r.wins / r.played) * 100)}%)
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {r.played - r.wins}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {(() => {
                        const x = awards.rating.get(r.id);
                        if (x?.eligible) return <RatingBadge value={x.avg} />;
                        if (!x) return <span className="text-zinc-600">–</span>;
                        return (
                          <Dica
                            conteudo={`Rating provisório: ${x.valid} de ${RATING_MIN_MATCHES} partidas válidas. Entra no pódio e nos destaques com ${RATING_MIN_MATCHES}.`}
                          >
                            <span className="tabular-nums text-zinc-500">
                              {n2(x.avg)}
                              <span className="ml-1 text-[10px] text-zinc-600">
                                {x.valid}/{RATING_MIN_MATCHES}
                              </span>
                            </span>
                          </Dica>
                        );
                      })()}
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums ${col("hs")}`}>
                      {s?.totals.hsPct == null ? "–" : `${n1(s.totals.hsPct)}%`}
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums ${col("mvp")}`}>
                      {mvpCounts.get(r.id) ?? 0}
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums ${col("kd")}`}>
                      {n2(s?.totals.kd)}
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums ${col("adr")}`}>
                      {n1(s?.totals.adr)}
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums ${commitmentColor(r.commitment)}`}>
                      {r.commitment}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 0 && (
        <p className="text-xs text-zinc-500">
          {ORDENS[ordem].average &&
            (ordem === "rating"
              ? `Em Rating, quem tem ${RATING_MIN_MATCHES}+ partidas válidas vem primeiro; depois vem o Rating provisório (em cinza, com quantas de ${RATING_MIN_MATCHES} já tem). `
              : `Em ${ORDENS[ordem].label}, quem tem menos de ${MIN_MATCHES_FOR_AVERAGES} partidas com stats fica no fim. `)}
          Rating = média do Rating das últimas 20 partidas válidas, pesada pelos rounds (1,00 é a média); vale para pódio e destaques a partir de 5 partidas válidas; antes disso aparece em cinza como provisório. MVP = vezes que foi o MVP da partida (maior Rating), só nas partidas completas; Rating só conta para quem jogou pelo menos metade dos rounds. A vitória é o que mais dá RP. Com a mesma campanha, o RP ainda muda pelo Rating de cada partida (até 15%
          a mais ou a menos) e pela força dos times: vencer o time mais forte rende mais, perder para o mais fraco
          custa mais.{" "}
          O RP já desconta o Nível de Comprometimento: cada falta no check-in tira {COMMITMENT.noShow} pontos e
          cada abandono {COMMITMENT.abandon}; cada partida jogada até o fim devolve {COMMITMENT.recoverPerMatch}.{" "}
          <Link href="/ajuda#comprometimento" className="underline hover:text-zinc-300">
            Como funciona
          </Link>
        </p>
      )}
    </div>
  );
}
