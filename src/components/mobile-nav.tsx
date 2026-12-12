"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { logout } from "@/app/actions/auth";

export type NavItem = { href: string; label: string };

/** Ícones do menu de baixo (traço simples, herdam a cor do texto). */
const ICONS: Record<string, ReactNode> = {
  "/": <path d="M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5" />,
  "/lobbies": (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 19c.6-3.3 3-5 6-5s5.4 1.7 6 5" />
      <circle cx="17" cy="9" r="2.4" />
      <path d="M16.5 14c2.4 0 4 1.4 4.5 4" />
    </>
  ),
  "/ranking": (
    <>
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7" />
    </>
  ),
  "/partidas": (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
    </>
  ),
  mais: <path d="M4 7h16M4 12h16M4 17h16" />,
};

function Icon({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className="size-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name]}
    </svg>
  );
}

const isActive = (path: string, href: string) =>
  href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);

/**
 * Menu fixo embaixo, só no celular: os 4 lugares mais usados + "Mais",
 * que abre a gaveta com o resto (e o Sair). Some a partir do md.
 */
export function MobileNav({
  main,
  more,
  external = [],
}: {
  main: NavItem[];
  more: NavItem[];
  /** Links que abrem fora do site (Notion), em nova aba. */
  external?: NavItem[];
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const moreActive = more.some((m) => isActive(path, m.href));

  // Fecha a gaveta ao trocar de página.
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) {
    setLastPath(path);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const tab = (active: boolean) =>
    `relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 font-display text-[0.7rem] font-semibold uppercase tracking-wider transition-colors ${
      active ? "text-amber-400" : "text-zinc-400 active:text-zinc-100"
    }`;

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Mais opções">
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
          />
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-zinc-800 bg-zinc-950 px-4 pt-3 pb-[calc(5rem+env(safe-area-inset-bottom))] shadow-2xl">
            <span aria-hidden className="mx-auto mb-3 block h-1 w-10 rounded-full bg-zinc-700" />
            <ul className="grid grid-cols-2 gap-2">
              {more.map((m) => (
                <li key={m.href}>
                  <Link
                    href={m.href}
                    aria-current={isActive(path, m.href) ? "page" : undefined}
                    className={`flex min-h-12 items-center rounded-lg border px-3 font-display font-semibold uppercase tracking-wider ${
                      isActive(path, m.href)
                        ? "border-amber-500/60 bg-amber-500/10 text-amber-300"
                        : "border-zinc-800 bg-zinc-900 text-zinc-200"
                    }`}
                  >
                    {m.label}
                  </Link>
                </li>
              ))}
              {external.map((m) => (
                <li key={m.href}>
                  <a
                    href={m.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-12 items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-3 font-display font-semibold uppercase tracking-wider text-zinc-200"
                  >
                    {m.label}
                    <span aria-hidden className="text-zinc-500">↗</span>
                    <span className="sr-only">(abre em nova aba)</span>
                  </a>
                </li>
              ))}
            </ul>
            <form action={logout} className="mt-3">
              <button className="btn min-h-11 w-full rounded-lg border border-zinc-800 text-sm text-zinc-400 hover:text-red-300">
                Sair da conta
              </button>
            </form>
          </div>
        </div>
      )}
      <nav
        aria-label="Menu do celular"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-zinc-800 bg-zinc-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="mx-auto flex max-w-lg">
          {main.map((m) => {
            const active = isActive(path, m.href);
            return (
              <li key={m.href} className="flex flex-1">
                <Link href={m.href} aria-current={active ? "page" : undefined} className={tab(active)}>
                  {active && <span aria-hidden className="absolute top-0 h-0.5 w-8 rounded-full bg-amber-500" />}
                  <Icon name={m.href} />
                  {m.label}
                </Link>
              </li>
            );
          })}
          <li className="flex flex-1">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              className={tab(open || moreActive)}
            >
              <Icon name="mais" />
              Mais
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
