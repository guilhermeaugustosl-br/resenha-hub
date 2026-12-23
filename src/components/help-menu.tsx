"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TourHost } from "@/components/tour";
import { autoStartTour, dismissInvite, startTour, useTour } from "@/lib/tour-store";
import { toursFor } from "@/lib/tours";
import type { Role } from "@/lib/permissions";

/** Lista dos tours, com o que já foi feito. Usada no botão "?" e na página de Ajuda. */
export function TourList({ role, ts, onStart, here }: { role: Role; ts: boolean; onStart?: () => void; here?: string }) {
  const { progress } = useTour();
  // O tour da página em que a pessoa está vem primeiro.
  const tours = [...toursFor(role, ts)].sort((a, b) => Number(b.path === here) - Number(a.path === here));
  return (
    <ul className="flex flex-col gap-2">
      {tours.map((t) => {
        const p = progress[t.id];
        const paused = !!p && !p.done && p.step > 0;
        return (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => {
                onStart?.();
                startTour(t.id);
              }}
              className="flex min-h-14 w-full items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-left hover:border-amber-500/60"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-zinc-100">{t.title}</span>
                <span className="block text-sm text-zinc-400">{t.summary}</span>
              </span>
              <span className={`shrink-0 text-sm font-semibold ${p?.done ? "text-emerald-400" : "text-amber-400"}`}>
                {p?.done ? "Feito ✓" : paused ? `Continuar ${p.step + 1}/${t.steps.length}` : "Começar"}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Botão "?" do cabeçalho: tours guiados + página de Ajuda. */
export function HelpMenu({ role, ts, newPlayerId }: { role: Role; ts: boolean; newPlayerId?: string }) {
  const { invited, ready } = useTour();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  // Cadastro novo: o tour abre sozinho no Bem-vindo (ou no início, se a pessoa
  // confirmou o e-mail em outro aparelho e entrou pelo login).
  useEffect(() => {
    if (newPlayerId && (path === "/bem-vindo" || path === "/")) autoStartTour(newPlayerId, path === "/" ? null : path);
  }, [newPlayerId, path]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Ajuda e tour guiado"
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative flex size-9 items-center justify-center rounded-full text-zinc-300 hover:bg-zinc-800 hover:text-white"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M9.3 9.3a2.8 2.8 0 1 1 4 2.6c-.9.4-1.3 1-1.3 1.9M12 17h.01" />
        </svg>
        {ready && !invited && <span aria-hidden className="absolute top-1 right-1 size-2 rounded-full bg-amber-500" />}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Ajuda e tour guiado"
          className="fixed inset-x-2 top-14 z-30 max-h-[calc(100dvh-8.5rem)] overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950 p-3 shadow-2xl sm:absolute sm:inset-x-auto sm:top-11 sm:right-0 sm:w-96"
        >
          <p className="px-1 pb-2 font-display text-lg font-bold uppercase text-cream">Tour guiado</p>
          <TourList role={role} ts={ts} here={path} onStart={close} />
          <Link
            href="/ajuda"
            onClick={close}
            className="mt-3 flex min-h-12 items-center justify-between rounded-lg border-t border-zinc-800 px-3 pt-1 font-semibold text-zinc-200 hover:text-amber-300"
          >
            Página de Ajuda <span aria-hidden>→</span>
          </Link>
        </div>
      )}
      <TourHost />
    </div>
  );
}

/** Convite no início e no Bem-vindo. Some depois do primeiro tour ou do "Agora não". */
export function TourInvite({ always = false }: { always?: boolean }) {
  const { invited, ready } = useTour();
  if (!always && (!ready || invited)) return null;
  return (
    <section
      aria-label="Tour guiado"
      className="flex w-full flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 sm:flex-row sm:items-center"
    >
      <div className="min-w-0 flex-1">
        <p className="font-display text-lg leading-tight font-bold uppercase text-cream">Conheça o site em 1 minuto</p>
        <p className="text-sm text-zinc-300">Um tour mostra onde fica cada coisa. Depois ele fica no botão ? lá em cima.</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => startTour("geral")}
          className="btn min-h-11 rounded-md bg-amber-500 px-4 text-zinc-950 hover:bg-amber-400"
        >
          Começar o tour
        </button>
        {!always && (
          <button type="button" onClick={dismissInvite} className="min-h-11 px-2 text-sm text-zinc-400 hover:text-zinc-100">
            Agora não
          </button>
        )}
      </div>
    </section>
  );
}
