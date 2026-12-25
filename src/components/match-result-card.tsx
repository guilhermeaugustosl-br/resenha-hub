import Link from "next/link";
import { mapImage } from "@/components/map-art";
import { ResultMark, Score } from "@/components/data";
import { PracticeTag } from "@/components/lobby-card";
import { formatLabel } from "@/lib/format";
import type { HistoryItem } from "@/lib/history-db";
import { mapsWon } from "@/lib/result";
import type { Team } from "@/lib/veto";

const when = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

const other = (t: Team): Team => (t === "A" ? "B" : "A");

/**
 * Cartão de uma partida no histórico: lateral e quadro V/D na cor do resultado de
 * `item.playerTeam`, com o placar e o time desse jogador primeiro e o vencedor um pouco
 * mais claro. Sem ponto de vista (quem vê não jogou) fica neutro, na ordem A x B.
 */
export function MatchResultCard({
  item,
  povLabel,
}: {
  item: HistoryItem;
  /** "Vitória de Fulano" quando o ponto de vista é de outro jogador. */
  povLabel?: string;
}) {
  const pov = item.playerTeam;
  const first: Team = pov ?? "A";
  const second = other(first);
  const won = pov ? pov === item.winner : null;
  const bo1 = item.format === "bo1" && item.maps[0]?.scoreA != null;
  const series = mapsWon(item.maps);
  const score = (t: Team) => (bo1 ? (t === "A" ? item.maps[0].scoreA : item.maps[0].scoreB) : series[t]);
  const mainMap = item.maps[0];
  const img = mainMap ? mapImage(mainMap.slug) ?? mapImage(mainMap.name) : null;
  const played = item.maps.filter((m) => m.scoreA != null && m.scoreB != null);
  const tone = won === null ? "text-zinc-100" : won ? "text-vitoria" : "text-derrota-hi";
  const teamClass = (t: Team) => (item.winner === t ? "text-lg text-zinc-100 sm:text-xl" : "text-base text-zinc-300 sm:text-lg");

  return (
    <Link
      href={`/partidas/${item.id}`}
      className="painel relative block overflow-hidden transition-colors duration-200 hover:border-linha-campo"
    >
      {img && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={img}
          alt=""
          aria-hidden
          loading="lazy"
          decoding="async"
          className="absolute inset-y-0 right-0 h-full w-3/5 mask-l-from-30% mask-l-to-100% object-cover opacity-35"
        />
      )}
      <span
        aria-hidden
        className={`absolute inset-y-0 left-0 w-1.5 ${won === null ? "bg-linha-campo" : won ? "bg-vitoria" : "bg-derrota"}`}
      />
      <div className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-3 pr-3 pl-5 sm:min-h-23 sm:grid-cols-[9.5rem_minmax(0,1fr)_auto] sm:gap-x-5 sm:pr-6 sm:pl-6">
        <span className="flex items-center gap-3 sm:gap-4">
          {won !== null && <ResultMark won={won} className="size-7 text-base sm:size-9 sm:text-lg" />}
          <Score
            first={score(first)}
            second={score(second)}
            won={won}
            firstWon={item.winner === first}
            className="text-3xl sm:text-4xl"
          />
        </span>
        <span className="min-w-0 max-sm:col-span-2 max-sm:row-start-2">
          <span className="block leading-snug wrap-anywhere">
            <span className={`font-display font-bold uppercase ${teamClass(first)}`}>Time {item.teamName[first]}</span>
            <span className="mx-1 text-sm text-zinc-300"> vs </span>
            <span className={`font-display font-bold uppercase ${teamClass(second)}`}>Time {item.teamName[second]}</span>
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-300">
            <span>{item.maps.map((m) => m.name).join(", ") || "Sem mapa"}</span>
            <Dot />
            <span>{formatLabel[item.format]}</span>
            {!bo1 && played.length > 1 && (
              <>
                <Dot />
                <span className="tabular-nums">
                  {played.map((m) => (first === "A" ? `${m.scoreA}:${m.scoreB}` : `${m.scoreB}:${m.scoreA}`)).join(", ")}
                </span>
              </>
            )}
            <Dot />
            <span>{when.format(item.finishedAt)}</span>
            {item.practice && <PracticeTag />}
          </span>
        </span>
        <span className={`rounded-controle bg-zinc-950/80 px-3 py-1 text-right font-display text-base leading-tight font-bold ${tone}`}>
          {won === null ? `Venceu: Time ${item.teamName[item.winner]}` : `${won ? "Vitória" : "Derrota"}${povLabel ? ` de ${povLabel}` : ""}`}
        </span>
      </div>
    </Link>
  );
}

const Dot = () => (
  <span aria-hidden className="text-zinc-400">
    •
  </span>
);
