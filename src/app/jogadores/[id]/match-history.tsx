import Link from "next/link";
import { estimatedReason, type MatchSituation } from "@/lib/history";
import { Dash, Delta, ResultMark, Score, TableBox } from "@/components/data";
import { Icon } from "@/components/icons";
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

const diaBR = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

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

const botao =
  "relative z-10 flex size-11 items-center justify-center rounded-controle text-zinc-300 hover:bg-superficie-alta hover:text-amber-300";

/**
 * Tabela de partidas do jogador, com a lateral na cor do resultado. No celular ficam
 * placar, mapa (com K/D/A e data embaixo), Rating e RP; a demo está na página da partida.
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
      <TableBox>
        <table className="tabela">
          <thead>
            <tr>
              <th className="text-left">Placar</th>
              <th className="text-left">Mapa</th>
              <th className="text-left max-md:hidden">Data</th>
              <th className="max-md:hidden">K / D / A</th>
              <th>Rating</th>
              <th className="max-md:pr-3">RP</th>
              <th className="w-px max-md:hidden">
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
              const kda = m.stats ? [m.stats.kills, m.stats.deaths, m.stats.assists] : null;
              const mapas = m.maps.map((x) => x.name).join(", ");
              const abrir = `Abrir a partida: ${m.won ? "vitória" : "derrota"}, ${p.mine ?? "?"} a ${p.theirs ?? "?"}${mapas && `, ${mapas}`}${m.finishedAt ? `, ${dataBR.format(m.finishedAt)}` : ""}`;
              return (
                <tr key={m.matchId} className="relative cursor-pointer">
                  <td
                    className={`h-14 text-left ${
                      m.won
                        ? "bg-linear-to-r from-vitoria/12 to-transparent shadow-[inset_4px_0_0_var(--color-vitoria)]"
                        : "bg-linear-to-r from-derrota/12 to-transparent shadow-[inset_4px_0_0_var(--color-derrota)]"
                    }`}
                  >
                    {/* O link cobre a linha inteira (after:inset-0): tocar em qualquer lugar abre a partida. */}
                    <Link
                      href={`/partidas/${m.matchId}`}
                      aria-label={abrir}
                      className="flex items-center gap-2 after:absolute after:inset-0 after:content-['']"
                    >
                      <ResultMark won={m.won} />
                      <Score first={p.mine} second={p.theirs} won={m.won} />
                      {m.format === "bo3" && <span className="text-meta text-zinc-400">{formatLabel.bo3}</span>}
                    </Link>
                  </td>
                  <td className="text-left max-md:w-full max-md:max-w-0">
                    {m.maps.length === 0 ? (
                      <Dash />
                    ) : (
                      <div className="flex flex-col gap-1 py-2 max-md:gap-0">
                        {m.maps.map((x, i) => {
                          const img = mapImage(x.name);
                          return (
                            <span key={i} className="flex items-center gap-2">
                              {img ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={img} alt="" aria-hidden className="h-6 w-11 rounded object-cover max-md:hidden" />
                              ) : (
                                <span aria-hidden className="h-6 w-11 rounded bg-superficie-alta max-md:hidden" />
                              )}
                              <span className="truncate">{x.name}</span>
                              {m.maps.length > 1 && (
                                <span className="text-meta text-zinc-400">
                                  {x.scoreMine ?? "?"}:{x.scoreTheirs ?? "?"}
                                </span>
                              )}
                            </span>
                          );
                        })}
                        <span className="truncate text-meta text-zinc-400 md:hidden">
                          {[kda?.join("/"), m.finishedAt && diaBR.format(m.finishedAt)].filter(Boolean).join(", ")}
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="text-left text-zinc-300 max-md:hidden">
                    {m.finishedAt ? `${dataBR.format(m.finishedAt)}, ${timeBR.format(m.finishedAt)}` : "sem data"}
                  </td>
                  <td className="max-md:hidden">{kda ? kda.join(" / ") : <Dash />}</td>
                  <td>
                    <span className="relative z-10">
                      <RatingBadge value={rating} />
                      {rating !== null && why && (
                        <Dica conteudo={why}>
                          <span className="ml-0.5 text-zinc-300">*</span>
                        </Dica>
                      )}
                    </span>
                  </td>
                  <td className="max-md:pr-3">
                    {rpDepois === null ? (
                      <Dash />
                    ) : (
                      <span className="inline-flex gap-x-1.5 max-md:flex-col-reverse max-md:items-end max-md:leading-snug">
                        <span className="max-md:text-meta max-md:text-zinc-400">{rpDepois}</span>
                        {delta !== null && <Delta value={delta} />}
                      </span>
                    )}
                  </td>
                  <td className="max-md:hidden">
                    <div className="flex items-center justify-end">
                      {demoCfg &&
                        demo.map((d) => {
                          const texto = demo.length > 1 ? `Baixar demo do mapa ${d.mapNumber + 1}` : "Baixar demo";
                          return (
                            <a key={d.mapNumber} href={demoDownloadUrl(d.objectKey, demoCfg)} className={botao} title={texto} aria-label={texto}>
                              <Icon name="baixa" />
                            </a>
                          );
                        })}
                      <Icon name="seta" className="mx-2 size-5 text-zinc-400" />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableBox>
      {estimadas && (
        <p className="text-meta text-zinc-400">
          * Rating estimado: partida sem detalhamento completo de multi-kills, encerrada antes do fim normal ou sem as
          stats finais do servidor. Não conta como MVP oficial.
        </p>
      )}
    </>
  );
}
