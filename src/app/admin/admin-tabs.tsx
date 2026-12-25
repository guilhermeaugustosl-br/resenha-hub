"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type AdminTab = { href: string; label: string };

/** Abas do Gerenciamento interno: dourada na tela atual, rolam de lado no celular. */
export function AdminTabs({ tabs }: { tabs: AdminTab[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Gerenciamento interno" className="-mx-4 overflow-x-auto px-4">
      <ul className="flex min-w-max gap-1 border-b border-zinc-700">
        {tabs.map((t) => {
          const active = path === t.href || path.startsWith(`${t.href}/`);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-11 items-center px-3 font-display text-lg font-semibold tracking-wide whitespace-nowrap uppercase ${
                  active
                    ? "text-amber-300 after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-amber-500"
                    : "text-zinc-300 hover:text-zinc-100"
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
