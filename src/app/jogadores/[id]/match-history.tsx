import Link from "next/link";
import { estimatedReason, type MatchSituation } from "@/lib/history";
import { mapImage } from "@/components/map-art";
import { Dica, RatingBadge } from "@/components/rating-badge";
import { formatLabel, timeBR } from "@/lib/format";
import { toRp } from "@/lib/balance";
import { demoDownloadUrl } from "@/lib/demos";
import type { ProfileMatch } from "@/lib/stats-db";

const dataBR = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "America/Sao_Paulo",
});

/** Placar mostrado: no MD1 os rounds do mapa; no MD3 os mapas ganhos. */
function placar(m: ProfileMatch): { mine: number | null; theirs: number | null } {
  if (m.maps.length === 1) return { mine: m.maps[0].scoreMine, theirs: m.maps[0].scoreTheirs };
  if (m.maps.length === 0) return { mine: null, theirs: null };
  let mine = 0;
  let theirs = 0;
  for (const x of m.maps) {
    if ((x.scoreMine ?? 0) > (x.scoreTheirs ?? 0)) mine++;
    else if ((x.scoreTheirs ?? 0) > (x.scoreMine ?? 0)) theirs++;
  }
  return { mine, theirs };
}

function IconeDownload() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-4" aria-hidden>
      <path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconeAbrir() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-4" aria-hidden>
      <path d="M14 5h5v5m0-5-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const botao =
  "flex size-8 items-center justify-center rounded-md border border-zinc-700 text-zinc-300 hover:border-amber-500/60 hover:text-amber-400";

/**
 * Tabela de partidas do jogador, no estilo da FACEIT: data, placar, RP depois
 * da partida (com o ganho ou a perda), Rating, K/D/A, mapa, demo e link.
 */
export function MatchHistoryTable({
  matches,
  playerId,
  perMatch,
  situation,
  demos,
  demoCfg,
}: {
  matches: ProfileMatch[];
  playerId: string;
  perMatch: Map<string, Map<string, number>>;
  situation: Map<string, MatchSituation | null>;
  demos: Map<number, { mapNumber: number; objectKey: string }[]>;
  demoCfg: { base: string; secret: string } | null;
}) {
  const estimadas = matches.some((m) => {
    const sit = situation.get(m.matchId);
    return sit && sit !== "completa";
  });
  return (
    <>
      <div className="relative overflow-x-auto rounded-xl border border-zinc-800">
        <table className="w-full min-w-[640px] border-separate border-spacing-y-1 px-1 text-sm">
          <thead>
            <tr className="text-left text-xs text-zinc-500">
              <th className="px-3 py-2 font-semibold">Data</th>
              <th className="px-3 py-2 font-semibold">Placar</th>
              <th className="px-3 py-2 font-semibold">RP</th>
              <th className="px-3 py-2 font-semibold">Rating</th>
              <th className="px-3 py-2 font-semibold">K/D/A</th>
              <th className="px-3 py-2 font-semibold">Mapa</th>
              <th className="px-3 py-2">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {matches.map((m) => {
              const p = placar(m);
              const rpDepois = m.ratingAfter === null ? null : toRp(m.ratingAfter);
              const delta = rpDepois === null ? null : rpDepois - toRp(m.ratingBefore);
              const rating = perMatch.get(m.matchId)?.get(playerId) ?? null;
              const sit = situation.get(m.matchId) ?? null;
              const why = sit && sit !== "completa" ? estimatedReason(sit, false) : null;
              const demo = demoCfg ? (demos.get(m.serverMatchId) ?? []) : [];
              const cor = m.won ? "text-emerald-400" : "text-red-400";
              return (
                <tr
                  key={m.matchId}
                  className="relative cursor-pointer bg-zinc-900/70 transition-colors hover:bg-zinc-800/80"
                >
                  <td className={`rounded-l-lg border-l-4 px-3 py-2 ${m.won ? "border-emerald-500" : "border-red-500"}`}>
                    {/* O link cobre a linha inteira (after:inset-0): tocar em qualquer lugar abre a partida. */}
                    <Link
                      href={`/partidas/${m.matchId}`}
                      aria-label="Abrir a partida"
                      className="block after:absolute after:inset-0 after:content-['']"
                    >
                      {m.finishedAt ? (
                        <>
                          <div className="whitespace-nowrap text-zinc-200">{dataBR.format(m.finishedAt)}</div>
                          <div className="text-xs text-zinc-500">{timeBR.format(m.finishedAt)}</div>
                        </>
                      ) : (
                        <span className="text-zinc-500">sem data</span>
                      )}
                    </Link>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span
                      className={`mr-2 inline-flex size-5 items-center justify-center rounded font-display text-xs font-bold text-zinc-950 ${
                        m.won ? "bg-emerald-500" : "bg-red-500"
                      }`}
                    >
                      {m.won ? "V" : "D"}
                    </span>
                    <span className="font-display font-bold tabular-nums">
                      <span className={cor}>{p.mine ?? "?"}</span>
                      <span className="text-zinc-400"> : {p.theirs ?? "?"}</span>
                    </span>
                    {m.format === "bo3" && <span className="ml-1 text-xs text-zinc-500">{formatLabel.bo3}</span>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                    {rpDepois === null ? (
                      <span className="text-zinc-600">–</span>
                    ) : (
                      <>
                        <span className="text-zinc-200">{rpDepois}</span>
                        {delta !== null && (
                          <span className={`ml-2 text-xs ${delta >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                            {delta > 0 ? "↑" : delta < 0 ? "↓" : "±"} {Math.abs(delta)}
                          </span>
                        )}
                      </>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <RatingBadge value={rating} />
                    {rating !== null && why && (
                      <span className="relative z-10">
                        <Dica conteudo={why}>
                          <span className="ml-0.5 text-zinc-400">*</span>
                        </Dica>
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums text-zinc-200">
                    {m.stats ? `${m.stats.kills} / ${m.stats.deaths} / ${m.stats.assists}` : <span className="text-zinc-600">–</span>}
                  </td>
                  <td className="px-3 py-2">
                    {m.maps.length === 0 ? (
                      <span className="text-zinc-600">–</span>
                    ) : (
                      <div className="flex flex-col gap-1">
                        {m.maps.map((x, i) => {
                          const img = mapImage(x.name);
                          return (
                            <span key={i} className="flex items-center gap-2 whitespace-nowrap text-zinc-200">
                              {img ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={img} alt="" aria-hidden className="h-5 w-8 rounded-sm object-cover" />
                              ) : (
                                <span aria-hidden className="h-5 w-8 rounded-sm bg-zinc-800" />
                              )}
                              {x.name}
                              {m.maps.length > 1 && (
                                <span className="text-xs text-zinc-500 tabular-nums">
                                  {x.scoreMine ?? "?"}–{x.scoreTheirs ?? "?"}
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className="rounded-r-lg px-3 py-2">
                    <div className="relative z-10 flex justify-end gap-1.5">
                      {demoCfg &&
                        demo.map((d) => (
                          <a
                            key={d.mapNumber}
                            href={demoDownloadUrl(d.objectKey, demoCfg)}
                            className={botao}
                            title={demo.length > 1 ? `Baixar demo do mapa ${d.mapNumber + 1}` : "Baixar demo"}
                            aria-label={demo.length > 1 ? `Baixar demo do mapa ${d.mapNumber + 1}` : "Baixar demo"}
                          >
                            <IconeDownload />
                          </a>
                        ))}
                      {demoCfg && demo.length === 0 && (
                        <span className={`${botao} cursor-not-allowed opacity-30`} title="Sem demo guardada" aria-label="Sem demo guardada">
                          <IconeDownload />
                        </span>
                      )}
                      <Link href={`/partidas/${m.matchId}`} className={botao} title="Abrir a partida" aria-label="Abrir a partida">
                        <IconeAbrir />
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {estimadas && (
        <p className="text-xs text-zinc-500">
          * Rating estimado: partida sem detalhamento completo de multi-kills, encerrada antes do fim normal ou sem as
          stats finais do servidor. Não conta como MVP oficial.
        </p>
      )}
    </>
  );
}
