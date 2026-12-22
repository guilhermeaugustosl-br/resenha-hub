import type { ReactNode } from "react";

type MapPhoto =
  | "ancient" | "anubis" | "cache" | "cobblestone" | "dust2"
  | "inferno" | "mirage" | "nuke" | "overpass" | "vertigo";

/** Foto de um mapa "impressa" em dourado e preto, atrás do topo da página. */
export function PosterPhoto({ map }: { map: MapPhoto }) {
  return (
    <div aria-hidden className="poster-photo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/maps/${map}.webp`} alt="" decoding="async" />
    </div>
  );
}

/**
 * Topo das páginas em formato de cartaz: foto do mapa de borda a borda, frase
 * a pincel, título gigante e a borda de baixo em papel rasgado.
 */
export function PageHero({
  map,
  kicker,
  title,
  children,
  actions,
  aside,
  narrow,
}: {
  map: MapPhoto;
  /** Frase curta a pincel, acima do título. */
  kicker?: ReactNode;
  title: ReactNode;
  /** Texto de apoio. */
  children?: ReactNode;
  actions?: ReactNode;
  /** Peça grande ao lado do título (no celular, embaixo). */
  aside?: ReactNode;
  /** Alinha com páginas de coluna estreita (max-w-xl). */
  narrow?: boolean;
}) {
  return (
    <header className="poster bleed">
      <PosterPhoto map={map} />
      <div
        className={`poster-body mx-auto flex w-full flex-col gap-8 px-4 pt-10 pb-14 sm:pt-14 sm:pb-16 ${
          narrow ? "max-w-[38rem]" : "max-w-6xl"
        } ${aside ? "lg:flex-row lg:items-end lg:justify-between lg:gap-12" : ""}`}
      >
        <div className={`flex min-w-0 flex-col gap-3 ${aside ? "lg:pb-4" : ""}`}>
          {kicker && <p className="brush text-xl text-amber-400 sm:text-2xl">{kicker}</p>}
          <h1 className="poster-title">{title}</h1>
          {children && <div className="max-w-xl text-[0.95rem] leading-relaxed text-zinc-200">{children}</div>}
          {actions && <div className="mt-2 flex flex-wrap items-center gap-3">{actions}</div>}
        </div>
        {aside}
      </div>
    </header>
  );
}
