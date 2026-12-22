"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Link do menu que fica dourado na página atual. */
export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const path = usePathname();
  const active = path === href || path.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`relative isolate shrink-0 px-3 py-2.5 font-display text-[0.95rem] font-semibold uppercase tracking-wide transition-colors before:absolute before:inset-x-0.5 before:inset-y-1 before:-z-10 before:-skew-x-12 ${
        active
          ? "text-zinc-950 before:bg-amber-500"
          : "text-zinc-300 hover:text-cream hover:before:bg-zinc-800"
      }`}
    >
      {children}
    </Link>
  );
}
