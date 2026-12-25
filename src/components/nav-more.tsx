"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { isActive, navLinkClass } from "@/components/nav-link";
import type { NavGroup } from "@/components/mobile-nav";

/** "Mais" do menu do computador: o que se usa menos, separado por assunto. */
export function NavMore({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const active = groups.some((g) => g.items.some((m) => isActive(path, m.href)));

  // Fecha ao trocar de página.
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) {
    setLastPath(path);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="menu-mais"
        onClick={() => setOpen((o) => !o)}
        className={`${navLinkClass(active)} flex items-center gap-1`}
      >
        Mais
        <Icon name="seta" className={`size-4 transition-transform duration-200 ease-mola motion-reduce:transition-none ${open ? "-rotate-90" : "rotate-90"}`} />
      </button>
      {open && (
        <div
          id="menu-mais"
          className="rh-pop absolute top-full left-0 z-30 mt-1 flex w-80 origin-top-left gap-2 rounded-cartao border border-zinc-700 bg-zinc-950 p-3 shadow-2xl"
        >
          {groups.map((g) => (
            <div key={g.title} className="flex-1">
              <p className="px-3 pt-1 pb-1 text-meta text-zinc-400">{g.title}</p>
              <ul>
                {g.items.map((m) => (
                  <li key={m.href}>
                    <Link
                      href={m.href}
                      aria-current={isActive(path, m.href) ? "page" : undefined}
                      className={`flex min-h-11 items-center rounded-controle px-3 font-medium hover:bg-superficie-alta hover:text-amber-300 ${
                        isActive(path, m.href) ? "text-amber-300" : "text-zinc-100"
                      }`}
                    >
                      {m.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
