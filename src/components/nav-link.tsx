"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export const isActive = (path: string, href: string) =>
  href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);

export const navLinkClass = (active: boolean) =>
  `relative min-h-11 shrink-0 py-2.5 font-display text-[0.95rem] font-semibold uppercase tracking-wider transition-colors ${
    active
      ? "text-amber-400 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-amber-500"
      : "text-zinc-400 hover:text-zinc-100"
  }`;

/** Link do menu que fica dourado na página atual. */
export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const active = isActive(usePathname(), href);
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={navLinkClass(active)}>
      {children}
    </Link>
  );
}
