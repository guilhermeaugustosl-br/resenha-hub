import Link from "next/link";
import { mapImage } from "@/components/map-art";
import { PracticeBadge } from "@/components/practice-badge";
import { formatLabel } from "@/lib/format";
import type { HistoryItem } from "@/lib/history-db";
import { mapsWon } from "@/lib/result";
import type { Team } from "@/lib/veto";

const when = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

const other = (t: Team): Team => (t === "A" ? "B" : "A");

/**
 * Cartão de uma partida no histórico: foto do mapa sombreada à direita, faixa
 * verde (vitória) ou vermelha (derrota) do ponto de vista de `item.playerTeam`
 * e o placar com o lado desse jogador primeiro. Sem ponto de vista (quem vê
 * não jogou), a faixa fica dourada e o placar segue a ordem A x B.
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
  const score = (t: Team) =>
    bo1 ? (t === "A" ? item.maps[0].scoreA : item.maps[0].scoreB) : series[t];
  const mainMap = item.maps[0];
  const img = mainMap ? mapImage(mainMap.slug) ?? mapImage(mainMap.name) : null;
  const accent =
    won === null ? "bg-amber-500" : won ? "bg-emerald-400" : "bg-red-500";
  const tone =
    won === null ? "text-amber-400" : won ? "text-emerald-400" : "text-red-400";

  return (
    <Link
      href={`/partidas/${item.id}`}
      className="group relative flex min-h-36 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 lift hover:border-zinc-600"
    >
      {img && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={img}
          alt=""
          aria-hidden
          loading="lazy"
          decoding="async"
          className="absolute inset-y-0 right-0 h-full w-[78%] object-cover opacity-90 transition-transform duration-500 group-hover:scale-105"
        />
      )}
      {/* Sombra: escuro à esquerda (texto legível) indo para a foto à direita. */}
      <span
        aria-hidden
        className="absolute inset-0 bg-[linear-gradient(90deg,#0b0907_28%,rgb(11_9_7/0.82)_52%,rgb(11_9_7/0.2)_80%,transparent),linear-gradient(0deg,rgb(11_9_7/0.6),transparent_45%)]"
      />
      <span aria-hidden className={`relative w-2 shrink-0 ${accent}`} />
      <div className="relative grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-5 gap-y-3 p-4 sm:grid-cols-[14rem_minmax(0,1fr)_auto] sm:p-6">
        <span className="numeral col-span-2 text-7xl whitespace-nowrap sm:col-span-1 sm:text-8xl">
          <span className={pov ? tone : item.winner === first ? "text-amber-400" : "text-zinc-300"}>
            {score(first)}
          </span>
          <span className="mx-1 text-zinc-500">:</span>
          <span className={!pov && item.winner === second ? "text-amber-400" : "text-zinc-300"}>
            {score(second)}
          </span>
        </span>
        <span className="col-span-2 flex min-w-0 flex-col gap-1 sm:col-span-1">
          <span className="font-display text-2xl leading-none font-extrabold uppercase text-cream sm:text-3xl">
            {item.maps.map((m) => m.name).join(" · ") || "Sem mapa"}
          </span>
          <span className="truncate text-zinc-200">
            Time {item.teamName[first]} vs Time {item.teamName[second]}
          </span>
          <span className="flex flex-wrap items-center gap-2 text-sm text-zinc-300">
            {when.format(item.finishedAt).replace(/\./g, "")} · {formatLabel[item.format]}
            {!bo1 && item.maps.length > 1 && (
              <span className="tabular-nums">
                {item.maps
                  .filter((m) => m.scoreA != null && m.scoreB != null)
                  .map((m) =>
                    first === "A" ? `${m.scoreA}-${m.scoreB}` : `${m.scoreB}-${m.scoreA}`,
                  )
                  .join(" · ")}
              </span>
            )}
            {item.practice && <PracticeBadge />}
          </span>
        </span>
        {won === null ? (
          <span className="col-span-2 text-sm font-semibold text-amber-400 sm:col-span-1">
            Vitória do Time {item.teamName[item.winner]}
          </span>
        ) : (
          <span className={`absolute top-6 right-4 sm:static ${tone}`}>
            <span className="stamp block bg-zinc-950/70 text-xl sm:text-3xl">{won ? "Vitória" : "Derrota"}</span>
            {povLabel && <span className="mt-2 block text-center text-sm font-semibold">de {povLabel}</span>}
          </span>
        )}
      </div>
    </Link>
  );
}
