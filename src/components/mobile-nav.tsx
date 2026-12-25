"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { logout } from "@/app/actions/auth";
import { Icon, type IconName } from "@/components/icons";
import { isActive } from "@/components/nav-link";
import { Button, buttonClass } from "@/components/ui";
import { InstallAppButton } from "@/components/install-app";

export type NavItem = { href: string; label: string };
export type NavGroup = { title: string; items: NavItem[] };

/** Ícones do menu de baixo. */
const ICONS: Record<string, IconName> = {
  "/": "casa",
  "/lobbies": "gente",
  "/agenda": "agenda",
  "/ranking": "trofeu",
};

/** Puxou a gaveta mais que isto para baixo: fecha. */
const DRAG_CLOSE = 72;

/**
 * Menu fixo embaixo, só no celular: os 4 lugares mais usados + "Mais",
 * que abre a gaveta com o resto (e o Sair). Some a partir do md.
 */
export function MobileNav({ main, more }: { main: NavItem[]; more: NavGroup[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const moreActive = more.some((g) => g.items.some((m) => isActive(path, m.href)));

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

  // Puxar a alça para baixo fecha a gaveta, como nos apps.
  const sheet = useRef<HTMLDivElement>(null);
  const from = useRef<number | null>(null);
  const drag = {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      from.current = e.clientY;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      if (from.current === null || !sheet.current) return;
      sheet.current.style.transition = "none";
      sheet.current.style.transform = `translateY(${Math.max(0, e.clientY - from.current)}px)`;
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      release();
      if (from.current !== null && e.clientY - from.current > DRAG_CLOSE) setOpen(false);
      from.current = null;
    },
    onPointerCancel() {
      release();
      from.current = null;
    },
  };
  function release() {
    sheet.current?.style.removeProperty("transition");
    sheet.current?.style.removeProperty("transform");
  }

  const tab = (active: boolean) =>
    `relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-meta font-medium transition-colors [&_svg]:transition-transform [&_svg]:duration-200 [&_svg]:ease-mola active:[&_svg]:scale-x-110 active:[&_svg]:scale-y-85 motion-reduce:[&_svg]:transform-none! ${
      active ? "text-amber-300" : "text-zinc-300 active:text-zinc-100"
    }`;

  return (
    <>
      <div data-aberta={open || undefined} className="gaveta fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Mais opções">
        <button
          type="button"
          aria-label="Fechar"
          onClick={() => setOpen(false)}
          className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
        />
        <div
          ref={sheet}
          data-folha
          className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-palco border-t border-zinc-700 bg-zinc-950 px-4 pb-[calc(5rem+env(safe-area-inset-bottom))] shadow-2xl"
        >
          <div aria-hidden {...drag} className="-mx-4 flex h-8 cursor-grab touch-none items-center justify-center">
            <span className="h-1 w-10 rounded-full bg-zinc-700" />
          </div>
          {more.map((g) => (
            <section key={g.title} aria-label={g.title} className="mb-3">
              <p className="mb-1.5 text-meta text-zinc-400">{g.title}</p>
              <ul className="grid grid-cols-2 gap-2">
                {g.items.map((m) => (
                  <li key={m.href}>
                    <Link
                      href={m.href}
                      aria-current={isActive(path, m.href) ? "page" : undefined}
                      className={`aperta flex min-h-12 items-center rounded-controle border px-3 text-base font-medium ${
                        isActive(path, m.href)
                          ? "border-amber-500 bg-amber-500/15 text-amber-300"
                          : "border-zinc-700 bg-zinc-900 text-zinc-100"
                      }`}
                    >
                      {m.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <InstallAppButton className={`mt-3 w-full ${buttonClass("secundario")}`} />
          <form action={logout} className="mt-3">
            <Button variant="leve" className="w-full">
              Sair da conta
            </Button>
          </form>
        </div>
      </div>
      <nav
        aria-label="Menu do celular"
        className="[view-transition-name:menu] fixed inset-x-0 bottom-0 z-50 border-t border-zinc-800 bg-zinc-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="mx-auto flex max-w-lg">
          {main.map((m) => {
            const active = isActive(path, m.href);
            return (
              <li key={m.href} className="flex flex-1">
                <Link href={m.href} aria-current={active ? "page" : undefined} className={tab(active)}>
                  {active && <span aria-hidden className="chega absolute top-0 h-0.5 w-8 rounded-full bg-amber-500" />}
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
