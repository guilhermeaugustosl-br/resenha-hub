"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { roleLabel } from "@/lib/cs-roles";
import {
  adrTone,
  kdTone,
  REFS,
  statSample,
  winPct,
  winTone,
  type PlayerCardData,
  type Tone,
} from "@/lib/player-card";
import { MIN_MATCHES_FOR_AVERAGES } from "@/lib/stats";
import { PatenteBadge } from "./patente";
import { PATENTES_VISIVEIS } from "@/lib/patentes";
import { PlayerAvatar } from "./player-avatar";
import { toRp } from "@/lib/balance";

const OPEN_DELAY = 220;
const CLOSE_DELAY = 160;
const PANEL_W = 288;
const GAP = 8;

// Destaque da linha com o card aberto: a linha ganha contorno e as outras
// linhas com card ficam apagadas (CSS em globals.css). Contador para a troca
// de um jogador para outro não apagar o destaque no meio do caminho.
let focusCount = 0;
/** A "linha" do jogador: o <li> que contém o card, ou o próprio bloco. */
const rowOf = (el: HTMLElement) => (el.closest("li") as HTMLElement | null) ?? el;

const toneClass: Record<Tone, string> = {
  pos: "text-emerald-400",
  neg: "text-red-400",
  neutral: "text-cream",
  muted: "text-zinc-500",
};

const n1 = (x: number) => x.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const n2 = (x: number) => x.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Card flutuante de stats de um jogador.
 *
 * - Mouse: abre ao parar em cima da área (com um pequeno atraso) e fecha ao
 *   sair dela; continua aberto enquanto o mouse está no próprio card.
 * - Toque e teclado: o botão "i" ao lado do nome abre e fecha; Esc fecha.
 * - Os dados já vêm prontos da página (uma leitura agrupada por página), então
 *   passar o mouse nunca consulta o banco.
 */
export function PlayerHoverCard({
  card,
  children,
  className = "",
}: {
  card: PlayerCardData | undefined;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panelId = useId();

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const place = useCallback(() => {
    const a = anchor.current?.getBoundingClientRect();
    if (!a) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const h = panel.current?.offsetHeight ?? 260;
    let left: number;
    let top: number;
    if (a.right + GAP + PANEL_W <= vw - GAP) {
      // Ao lado direito: não cobre a linha nem os botões do jogador.
      left = a.right + GAP;
      top = a.top;
    } else if (a.left - GAP - PANEL_W >= GAP) {
      left = a.left - GAP - PANEL_W;
      top = a.top;
    } else {
      // Tela estreita: embaixo (ou em cima, se não couber).
      left = Math.min(Math.max(GAP, a.left), vw - PANEL_W - GAP);
      top = a.bottom + GAP + h <= vh - GAP ? a.bottom + GAP : a.top - GAP - h;
    }
    top = Math.min(Math.max(GAP, top), Math.max(GAP, vh - h - GAP));
    setPos({ top, left: Math.max(GAP, left) });
  }, []);

  const show = useCallback(() => {
    clear();
    place();
    setOpen(true);
  }, [place]);
  const hide = useCallback(() => {
    clear();
    setOpen(false);
  }, []);

  // Reposiciona com a altura real do card; Esc e toque fora fecham.
  useEffect(() => {
    if (!open) return;
    place();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        hide();
        button.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!anchor.current?.contains(t) && !panel.current?.contains(t)) hide();
    };
    // Rolar ou girar a tela: o card acompanha o jogador (um ajuste por quadro).
    let frame = 0;
    const follow = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", follow, { passive: true, capture: true });
    window.addEventListener("resize", follow);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", follow, { capture: true });
      window.removeEventListener("resize", follow);
    };
  }, [open, place, hide]);
  useEffect(() => clear, []);
  // Marca a linha para o efeito de foco (só visual).
  useEffect(() => {
    const el = anchor.current;
    if (!el) return;
    const row = rowOf(el);
    row.setAttribute("data-stats-row", "");
    return () => row.removeAttribute("data-stats-row");
  }, []);
  useEffect(() => {
    const el = anchor.current;
    if (!open || !el) return;
    const row = rowOf(el);
    row.setAttribute("data-stats-active", "");
    focusCount++;
    document.body.setAttribute("data-stats-focus", "");
    return () => {
      row.removeAttribute("data-stats-active");
      focusCount = Math.max(0, focusCount - 1);
      if (!focusCount) document.body.removeAttribute("data-stats-focus");
    };
  }, [open]);

  if (!card) return <div className={className}>{children}</div>;

  const enter = (e: RPointerEvent) => {
    if (e.pointerType !== "mouse") return;
    clear();
    if (!open) timer.current = setTimeout(show, OPEN_DELAY);
  };
  const leave = (e: RPointerEvent) => {
    if (e.pointerType !== "mouse") return;
    clear();
    timer.current = setTimeout(hide, CLOSE_DELAY);
  };

  return (
    <div ref={anchor} className={`flex min-w-0 items-center gap-1 ${className}`} onPointerEnter={enter} onPointerLeave={leave}>
      <div className="min-w-0 flex-1">{children}</div>
      <button
        ref={button}
        type="button"
        aria-label={`Ver stats de ${card.nickname}`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? hide() : show())}
        className={`relative -my-1 flex size-8 after:absolute after:-inset-1.5 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors ${open ? "bg-amber-500/20 text-amber-300" : "text-zinc-500 hover:bg-zinc-800 hover:text-amber-300"}`}
      >
        <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="currentColor">
          <rect x="2" y="8" width="3" height="6" rx="1" />
          <rect x="6.5" y="4" width="3" height="10" rx="1" />
          <rect x="11" y="6" width="3" height="8" rx="1" />
        </svg>
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={panel}
            id={panelId}
            role="dialog"
            aria-label={`Stats de ${card.nickname}`}
            onPointerEnter={(e) => e.pointerType === "mouse" && clear()}
            onPointerLeave={leave}
            style={{ top: pos.top, left: pos.left, width: PANEL_W }}
            className="rh-pop fixed z-50 rounded-xl border border-amber-500/30 bg-zinc-950 p-3 text-left text-zinc-100 shadow-[0_18px_40px_-12px_rgb(0_0_0/0.8),0_0_0_1px_rgb(232_159_26/0.08)]"
          >
            <CardBody card={card} />
          </div>,
          document.body,
        )}
    </div>
  );
}

function Metric({ label, value, tone, hint }: { label: string; value: string; tone: Tone; hint?: string }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-2 py-1.5" title={hint} data-metric={label}>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">{label}</div>
      <div className={`font-display text-lg leading-tight font-bold tabular-nums ${toneClass[tone]}`}>{value}</div>
    </div>
  );
}

export function CardBody({ card }: { card: PlayerCardData }) {
  const sample = statSample(card.statMatches);
  const t = card.totals;
  const has = sample !== "none";
  const wp = winPct(card.wins, card.played);
  const main = roleLabel(card.roles.main);
  const alt = roleLabel(card.roles.alt);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2.5">
        <PlayerAvatar
          nickname={card.nickname}
          url={card.avatarUrl}
          className="size-10 bg-amber-500 text-lg text-zinc-950 ring-2 ring-amber-500/30"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-cream">{card.nickname}</p>
          {!card.patente ? (
            <span className="text-xs text-zinc-500">jogador de teste</span>
          ) : (
            PATENTES_VISIVEIS && <PatenteBadge p={card.patente} />
          )}
        </div>
        <div className="text-right">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">RP</div>
          <div className="font-display text-2xl leading-none font-bold tabular-nums text-amber-400">{toRp(card.rating)}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5 text-xs">
        <div className="rounded-lg border border-zinc-800 px-2 py-1">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">Principal</div>
          <div className={main ? "font-semibold text-amber-300" : "text-zinc-600"}>{main ?? "não informada"}</div>
        </div>
        <div className="rounded-lg border border-zinc-800 px-2 py-1">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">Secundária</div>
          <div className={alt ? "font-semibold text-zinc-200" : "text-zinc-600"}>{alt ?? "—"}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <Metric label="K/D" value={has && t.kd !== null ? n2(t.kd) : "–"} tone={kdTone(t.kd, sample)} hint="Referência: 1,00" />
        <Metric
          label="ADR"
          value={has && t.adr !== null ? n1(t.adr) : "–"}
          tone={adrTone(t.adr, sample)}
          hint={`Referência: ${REFS.adrLow}–${REFS.adrHigh} de dano por round`}
        />
        <Metric
          label="HS%"
          value={has && t.hsPct !== null ? `${n1(t.hsPct)}%` : "–"}
          tone={has ? "neutral" : "muted"}
          hint="Abates com tiro na cabeça (sem cor: mais nem sempre é melhor)"
        />
        <Metric
          label="Vitórias"
          value={wp === null ? "–" : `${wp}%`}
          tone={winTone(wp, card.played)}
          hint={card.played ? `${card.wins} de ${card.played} partidas` : undefined}
        />
      </div>

      <p className="text-[11px] leading-snug text-zinc-500">
        {card.played === 0 ? (
          "Ainda sem partidas válidas."
        ) : (
          <>
            {card.played} {card.played === 1 ? "partida válida" : "partidas válidas"}
            {card.statMatches < card.played && ` · K/D, ADR e HS% de ${card.statMatches} com stats do servidor`}
            {sample === "small" && (
              <span className="block text-amber-300/80">
                Amostra pequena: médias valem a partir de {MIN_MATCHES_FOR_AVERAGES} partidas com stats.
              </span>
            )}
          </>
        )}
      </p>
      <Link href={`/jogadores/${card.id}`} className="text-xs font-semibold text-amber-400 hover:text-amber-300">
        Ver perfil completo →
      </Link>
    </div>
  );
}
