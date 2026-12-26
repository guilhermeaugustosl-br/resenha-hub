import type { ReactNode } from "react";

/** Ícones do site: traço de 1,75 em caixa de 24, herdam a cor do texto. */
const ICONS = {
  casa: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />,
  gente: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-4 3-6 6.5-6s5.9 2 6.5 6M16 4.8a3.5 3.5 0 010 6.4M18 14.6c2 .9 3.2 2.7 3.5 5.4" />
    </>
  ),
  agenda: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10h16M8 3v4M16 3v4M9 15l2 2 4-4" />
    </>
  ),
  trofeu: <path d="M8 4h8v6a4 4 0 01-8 0zM8 6H4c0 3 1.5 5 4.2 5M16 6h4c0 3-1.5 5-4.2 5M12 14v4M8 20h8" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8v.01" />
    </>
  ),
  alerta: <path d="M12 4l9 16H3zM12 10v4M12 17v.01" />,
  ok: <path d="M5 12.5l4.5 4.5L19 7" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  mais: <path d="M12 5v14M5 12h14" />,
  busca: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  baixa: <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />,
  compartilha: (
    <>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="17.5" cy="5.5" r="2.5" />
      <circle cx="17.5" cy="18.5" r="2.5" />
      <path d="M8.2 10.8l7.1-4.1M8.2 13.2l7.1 4.1" />
    </>
  ),
  externo: <path d="M14 5h5v5M19 5l-8 8M17 14v5H5V7h5" />,
  seta: <path d="M9 5l7 7-7 7" />,
  volta: <path d="M15 5l-7 7 7 7" />,
  ajusta: (
    <>
      <path d="M4 8h10M18 8h2M4 16h2M10 16h10" />
      <circle cx="16" cy="8" r="2" />
      <circle cx="8" cy="16" r="2" />
    </>
  ),
  estrela: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z" />,
  mira: (
    <>
      <circle cx="12" cy="12" r="6.5" />
      <path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5" />
    </>
  ),
  raio: <path d="M13 3L5 14h6l-1 7 8-11h-6z" />,
  chama: <path d="M12 21c-4 0-6.5-2.7-6.5-6.2 0-3.8 3-5.3 4-8.3.3 2 1.2 3 2.2 3.5C12.5 7.5 12 5 11 3c4.5 1.8 7.5 6.5 7.5 11 0 4.2-2.5 7-6.5 7z" />,
  ingresso: <path d="M3 8h18v3a2 2 0 000 4v3H3v-3a2 2 0 000-4zM14 8v10" />,
  medalha: (
    <>
      <circle cx="12" cy="15" r="5" />
      <path d="M9 10.5L6 3h4l2 4 2-4h4l-3 7.5" />
    </>
  ),
  dado: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M8.5 8.5v.01M15.5 15.5v.01M12 12v.01" />
    </>
  ),
  escudo: <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM9 12l2 2 4-4" />,
  cadeado: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </>
  ),
  avanca: <path d="M5 6l6 6-6 6M13 6l6 6-6 6" />,
  divisa: <path d="M5 10l7-5 7 5M5 15l7-5 7 5M5 20l7-5 7 5" />,
  podio: <path d="M3 20v-6h6v6M9 20V8h6v12M15 20v-8h6v8zM3 20h18" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

/** Enfeite por padrão. Passe `label` só quando o ícone for a única informação. */
export function Icon({ name, label, className = "size-5" }: { name: IconName; label?: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name]}
    </svg>
  );
}

/** Marca da Steam (Simple Icons, CC0): é preenchida, por isso fica fora do Icon. */
export function SteamIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={`shrink-0 ${className}`} fill="currentColor">
      <path d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.5 1.009 2.455-.397.957-1.497 1.41-2.454 1.012H7.54zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273-.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.253 0-2.265-1.014-2.265-2.265z" />
    </svg>
  );
}
