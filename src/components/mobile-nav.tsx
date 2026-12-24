"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { logout } from "@/app/actions/auth";
import { Icon, type IconName } from "@/components/icons";
import { InstallAppButton } from "@/components/install-app";

export type NavItem = { href: string; label: string };

/** Ícones do menu de baixo. */
const ICONS: Record<string, IconName> = {
  "/": "casa",
  "/lobbies": "gente",
  "/agenda": "agenda",
  "/ranking": "trofeu",
};

const isActive = (path: string, href: string) =>
  href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);

/**
 * Menu fixo embaixo, só no celular: os 4 lugares mais usados + "Mais",
 * que abre a gaveta com o resto (e o Sair). Some a partir do md.
 */
export function MobileNav({ main, more }: { main: NavItem[]; more: NavItem[] }) {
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
    `relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-meta font-medium transition-colors ${
      active ? "text-amber-300" : "text-zinc-300 active:text-zinc-100"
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
            </ul>
            <InstallAppButton className="btn mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-amber-500/60 bg-amber-500/10 font-display font-semibold uppercase tracking-wider text-amber-300" />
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
                  <Icon name={ICONS[m.href] ?? "menu"} className="size-6" />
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
              <Icon name="menu" className="size-6" />
              Mais
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
