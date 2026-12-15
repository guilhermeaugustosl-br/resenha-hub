/**
 * Abertura com a mira se desenhando e o contador de 0 a 100%.
 * Só aparece na primeira página aberta da sessão e some sozinha (CSS),
 * então nunca prende o site, mesmo se o JavaScript falhar ou demorar.
 */
const seenScript = `try{if(sessionStorage.getItem("rh-splash"))document.documentElement.classList.add("splash-seen");else sessionStorage.setItem("rh-splash","1")}catch(e){}`;

export function Splash() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: seenScript }} />
      <div className="splash" aria-hidden>
        <div className="flex flex-col items-center gap-5">
          <svg viewBox="0 0 64 64" fill="none" className="splash-scope size-24 text-amber-500">
            <circle className="splash-ring" cx="32" cy="32" r="26" stroke="currentColor" strokeWidth="3.5" />
            <circle
              className="scope-spin"
              cx="32"
              cy="32"
              r="20.5"
              stroke="currentColor"
              strokeWidth="1.25"
              strokeDasharray="2 3.2"
              opacity=".55"
            />
            <path d="M32 1v11M32 52v11M1 32h11M52 32h11" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
            <g fill="#f3e6d0" stroke="#f3e6d0">
              <path d="M21 29h20v2.2c0 6.2-4.6 11.3-10 11.3s-10-5.1-10-11.3z" strokeWidth="0" />
              <path d="M40.6 31.4h2.2a3.6 3.6 0 0 1 0 7.2h-3.4" strokeWidth="2.4" fill="none" strokeLinecap="round" />
              <path d="M18.5 45.5h25" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M27.4 25.5c-1.6-2.2 1.6-3.6 0-6M33.4 25.5c-1.6-2.2 1.6-3.6 0-6" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            </g>
          </svg>
          <span className="font-brush text-4xl text-cream -rotate-2">Resenha</span>
          <div className="flex w-48 flex-col gap-2">
            <div className="h-0.5 overflow-hidden rounded-full bg-zinc-800">
              <div className="splash-bar h-full bg-amber-500 shadow-[0_0_10px_rgb(232_159_26/0.8)]" />
            </div>
            <div className="flex justify-between font-display text-xs font-semibold uppercase tracking-[0.3em] text-zinc-500">
              <span>Carregando</span>
              <span className="splash-pct tabular-nums text-amber-400" />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
