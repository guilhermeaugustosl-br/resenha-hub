import type { ComponentProps } from "react";

/**
 * Símbolo da Resenha: a mira do CS com a xícara da resenha no meio.
 * Cores vêm de `currentColor` (anel) e do creme da marca (xícara).
 */
export function LogoMark({ className = "", cup = true, ...props }: ComponentProps<"svg"> & { cup?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className} {...props}>
      <circle cx="32" cy="32" r="26" stroke="currentColor" strokeWidth="3.5" />
      <circle cx="32" cy="32" r="20.5" stroke="currentColor" strokeWidth="1.25" strokeDasharray="2 3.2" opacity=".55" />
      <path d="M32 1v11M32 52v11M1 32h11M52 32h11" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
      {cup && (
      <g fill="var(--color-cream, #f3e6d0)" stroke="var(--color-cream, #f3e6d0)">
        <path d="M21 29h20v2.2c0 6.2-4.6 11.3-10 11.3s-10-5.1-10-11.3z" strokeWidth="0" />
        <path d="M40.6 31.4h2.2a3.6 3.6 0 0 1 0 7.2h-3.4" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <path d="M18.5 45.5h25" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M27.4 25.5c-1.6-2.2 1.6-3.6 0-6M33.4 25.5c-1.6-2.2 1.6-3.6 0-6" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      </g>
      )}
    </svg>
  );
}

/** Logo completo: símbolo + "RESENHA HUB". */
export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  const big = size === "lg";
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark className={`${big ? "size-20" : "size-9"} shrink-0 text-amber-500`} />
      <span className="flex flex-col leading-none">
        <span className={`font-brush text-cream ${big ? "text-5xl" : "text-xl"} -rotate-2`}>Resenha</span>
        <span
          className={`font-display font-bold uppercase text-amber-500 ${big ? "mt-1 text-lg tracking-[0.5em]" : "text-[0.7rem] tracking-[0.42em]"}`}
        >
          Hub · CS2
        </span>
      </span>
    </span>
  );
}
