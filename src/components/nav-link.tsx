"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

/** Link do menu que fica dourado na página atual. */
export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const path = usePathname();
  const active = path === href || path.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`relative shrink-0 py-2.5 font-display text-[0.95rem] font-semibold uppercase tracking-wider transition-colors ${
        active
          ? "text-amber-400 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-amber-500"
          : "text-zinc-400 hover:text-zinc-100"
      }`}
    >
      {children}
    </Link>
  );
}

/** "Admin ▾" do menu do computador: agrupa as telas de organização. */
export function NavGroup({ label, items }: { label: string; items: { href: string; label: string }[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) {
    setLastPath(path);
    setOpen(false);
  }
  const active = items.some((i) => path === i.href || path.startsWith(`${i.href}/`));
  return (
    <div className="relative shrink-0" onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1 py-2.5 font-display text-[0.95rem] font-semibold uppercase tracking-wider ${
          active ? "text-amber-400" : "text-zinc-400 hover:text-zinc-100"
        }`}
      >
        {label}
        <svg viewBox="0 0 12 12" aria-hidden className={`size-3 transition-transform ${open ? "rotate-180" : ""}`}>
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      </button>
      {open && (
        <ul className="absolute right-0 top-full z-30 min-w-44 rounded-lg border border-zinc-800 bg-zinc-950 p-1 shadow-2xl">
          {items.map((i) => (
            <li key={i.href}>
              <Link
                href={i.href}
                className="block rounded-md px-3 py-2 font-display text-sm font-semibold uppercase tracking-wider text-zinc-300 hover:bg-zinc-900 hover:text-amber-300"
              >
                {i.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
