"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type AdminTab = { href: string; label: string };

/** Abas do Gerenciamento interno: dourada na tela atual, rolam de lado no celular. */
export function AdminTabs({ tabs }: { tabs: AdminTab[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Gerenciamento interno" className="-mx-4 overflow-x-auto px-4">
      <ul className="flex min-w-max gap-1 border-b border-zinc-800">
        {tabs.map((t) => {
          const active = path === t.href || path.startsWith(`${t.href}/`);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`relative block px-3 py-2.5 font-display text-sm font-semibold uppercase tracking-wider transition-colors ${
                  active
                    ? "text-amber-400 after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-amber-500"
                    : "text-zinc-400 hover:text-zinc-100"
                }`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
