"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui";
import { clearBack, moveTour, pauseTour, skipTour, useTour } from "@/lib/tour-store";
import { placeCard, stepPath, tourById, type Tour } from "@/lib/tours";

/** Espera pelo alvo depois que a página terminou de carregar. */
const WAIT_MS = 1_500;
/** De quanto em quanto tempo a contagem confere o que está na tela. */
const COUNT_MS = 500;
/** Limite com a tela ainda em "Carregando..." (4G ruim). */
const WAIT_LOADING_MS = 12_000;

function findTarget(target: string | string[]): HTMLElement | null {
  for (const sel of Array.isArray(target) ? target : [target]) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

/**
 * Posição e total contando só os passos que aparecem para esta pessoa: quem já
 * ligou o TS, por exemplo, não tem na tela os passos de ligar.
 */
function countSteps(tour: Tour, index: number) {
  const visible = tour.steps.map((s, i) => i === index || !s.optional || !!findTarget(s.target!));
  return { at: visible.slice(0, index + 1).filter(Boolean).length, total: visible.filter(Boolean).length };
}

/** Deixa o alvo numa altura em que cabe o balão. Menus fixos não precisam. */
function reveal(el: HTMLElement) {
  if (el.closest('body > header, nav[aria-label="Menu do celular"]')) return;
  const r = el.getBoundingClientRect();
  const vh = window.innerHeight;
  const header = document.querySelector<HTMLElement>("body > header")?.offsetHeight ?? 64;
  const top = r.height > vh * 0.4 ? header + 16 : vh * 0.28;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: window.scrollY + r.top - top, behavior: reduce ? "auto" : "smooth" });
}

/** Tela escura com um buraco arredondado em volta do alvo (o buraco deixa o toque passar). */
function holePath(w: number, h: number, r: { top: number; left: number; width: number; height: number }) {
  const { left: x, top: y } = r;
  const q = Math.min(12, r.width / 2, r.height / 2);
  const x2 = x + r.width;
  const y2 = y + r.height;
  return `path(evenodd, "M0 0H${w}V${h}H0Z M${x + q} ${y}H${x2 - q}A${q} ${q} 0 0 1 ${x2} ${y + q}V${y2 - q}A${q} ${q} 0 0 1 ${x2 - q} ${y2}H${x + q}A${q} ${q} 0 0 1 ${x} ${y2 - q}V${y + q}A${q} ${q} 0 0 1 ${x + q} ${y}Z")`;
}

/** Fica no cabeçalho: vive entre as páginas, então o tour atravessa a navegação. */
export function TourHost() {
  const { active, back } = useTour();
  const router = useRouter();
  const tour = active && tourById(active.id);

  // Fechou: volta para onde a pessoa estava (ex.: o Bem-vindo do cadastro).
  useEffect(() => {
    if (active || !back) return;
    clearBack();
    router.push(back);
  }, [active, back, router]);

  if (!active || !tour) return null;
  // Uma montagem por passo: cada um procura o próprio alvo do zero.
  return <StepOverlay key={`${tour.id}-${active.step}`} tour={tour} index={active.step} dir={active.dir} />;
}

function StepOverlay({ tour, index, dir }: { tour: Tour; index: number; dir: 1 | -1 }) {
  const router = useRouter();
  const pathname = usePathname();
  const step = tour.steps[index];
  const path = stepPath(tour, index);
  const here = pathname === path;
  const [{ at, total }, setCount] = useState({ at: index + 1, total: tour.steps.length });
  const last = at === total;

  const [phase, setPhase] = useState<"busca" | "alvo" | "centro">("busca");
  // Já estava nesta página: o que não está na tela não vai aparecer sozinho.
  const [settled] = useState(here);
  const target = useRef<HTMLElement | null>(null);
  const arrived = useRef(false);
  const dim = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const arrow = useRef<HTMLSpanElement>(null);

  // Vai para a página do passo. Se a pessoa sair dela no meio, o tour pausa.
  useEffect(() => {
    if (here) arrived.current = true;
    else if (arrived.current) {
      clearBack(); // ela escolheu outra página: não puxa de volta
      pauseTour();
    }
    else router.push(path);
  }, [here, path, router]);

  // Acha o alvo e acompanha a posição dele (rolagem, animação, tela girando).
  // Escreve direto no estilo para não redesenhar o React a cada quadro.
  useEffect(() => {
    if (!here) return;
    let frame = 0;
    let given = !step.target;
    const since = performance.now();
    if (given) frame = requestAnimationFrame(() => setPhase("centro"));

    const draw = () => {
      frame = requestAnimationFrame(draw);
      if (!given && !target.current?.isConnected) {
        target.current = findTarget(step.target!);
        if (target.current) {
          reveal(target.current);
          setPhase("alvo");
        } else {
          const waited = performance.now() - since;
          const loading = !!document.querySelector("main .shimmer");
          // Passo opcional numa página pronta some na hora: esperar aqui, passo a
          // passo, deixava a tela escura e sem balão, como se tivesse travado.
          const wait = loading ? WAIT_LOADING_MS : settled && step.optional ? 0 : WAIT_MS;
          if (waited < wait) return;
          // Passo opcional some; o primeiro não tem para onde voltar, então segue.
          if (step.optional) return moveTour(index === 0 ? 1 : dir);
          given = true;
          setPhase("centro");
        }
      }
      if (!card.current || !dim.current || !ring.current || !arrow.current) return;
      const view = { width: document.documentElement.clientWidth, height: window.innerHeight };
      const r = target.current?.getBoundingClientRect();
      let hole = null;
      if (r) {
        const pad = 6;
        const left = Math.max(4, r.left - pad);
        const top = Math.max(4, r.top - pad);
        hole = {
          left,
          top,
          width: Math.max(0, Math.min(view.width - 4, r.right + pad) - left),
          height: Math.max(0, Math.min(view.height - 4, r.bottom + pad) - top),
        };
      }
      dim.current.style.clipPath = hole ? holePath(window.innerWidth, view.height, hole) : "none";
      ring.current.style.display = hole ? "block" : "none";
      if (hole) for (const k of ["left", "top", "width", "height"] as const) ring.current.style[k] = `${hole[k]}px`;
      const place = placeCard(hole, { width: card.current.offsetWidth, height: card.current.offsetHeight }, view);
      card.current.style.left = `${place.left}px`;
      card.current.style.top = `${place.top}px`;
      arrow.current.style.display = place.arrow ? "block" : "none";
      if (place.arrow) {
        arrow.current.style.left = `${place.arrow.left - 7}px`;
        arrow.current.style.top = place.arrow.side === "top" ? "-7px" : "";
        arrow.current.style.bottom = place.arrow.side === "bottom" ? "-7px" : "";
      }
    };
    const start = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(start);
    };
  }, [here, step, index, dir, settled]);

  // A página pode terminar de carregar, ou mudar, com o passo aberto.
  useEffect(() => {
    if (!here) return;
    const count = () => {
      if (document.querySelector("main .shimmer")) return;
      const next = countSteps(tour, index);
      setCount((c) => (c.at === next.at && c.total === next.total ? c : next));
    };
    const first = requestAnimationFrame(count);
    const timer = setInterval(count, COUNT_MS);
    return () => {
      cancelAnimationFrame(first);
      clearInterval(timer);
    };
  }, [here, tour, index]);

  // Passo de fazer: tocar no próprio alvo avança.
  useEffect(() => {
    const el = target.current;
    if (phase !== "alvo" || !step.click || !el) return;
    const go = () => moveTour(1);
    el.addEventListener("click", go);
    return () => el.removeEventListener("click", go);
  }, [phase, step.click]);

  // O foco vai para o balão, para o leitor de tela ler e o teclado funcionar.
  useEffect(() => {
    if (phase !== "busca") card.current?.focus({ preventScroll: true });
  }, [phase]);

  const next = () => (step.click && target.current ? target.current.click() : moveTour(1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return pauseTour();
      if (e.key === "ArrowLeft") return moveTour(-1);
      if (e.key === "ArrowRight" && !step.click) return moveTour(1);
      if (e.key !== "Tab" || !card.current) return;
      // Tab fica dentro do balão.
      const buttons = [...card.current.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      buttons[(at + (e.shiftKey ? (at < 0 ? 0 : -1) : 1) + buttons.length) % buttons.length]?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step.click]);

  const shown = phase !== "busca";
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[65]" data-testid="tour" data-phase={phase}>
      <div ref={dim} className="pointer-events-auto absolute inset-0 bg-black/75" />
      {!step.click && <div className="pointer-events-auto absolute inset-0" />}
      <div
        ref={ring}
        aria-hidden
        className="absolute hidden rounded-cartao border-2 border-amber-400"
      />
      <div
        ref={card}
        role="dialog"
        aria-labelledby="tour-titulo"
        aria-describedby="tour-texto"
        tabIndex={-1}
        className={`absolute top-0 left-0 w-[min(22rem,calc(100vw-1.5rem))] rounded-cartao border border-amber-700 bg-zinc-900 p-4 text-left shadow-2xl outline-none sm:p-5 ${
          shown ? "pointer-events-auto rh-pop" : "invisible"
        }`}
      >
        <span ref={arrow} aria-hidden className="absolute hidden size-3.5 rotate-45 bg-amber-500" />
        <div className="relative">
          <h2 id="tour-titulo" className="text-xl leading-tight font-bold text-zinc-100">
            {step.title}
          </h2>
          <p id="tour-texto" className="mt-2 text-base leading-relaxed text-zinc-200">
            {step.text}
          </p>
          <div className="mt-4 flex items-center justify-between gap-4 text-sm text-zinc-300">
            <span className="tabular-nums">
              {at} / {total}
            </span>
            <span aria-hidden className="h-1.5 w-28 overflow-hidden rounded-full bg-zinc-700">
              <span className="block h-full rounded-full bg-amber-500" style={{ width: `${(at / total) * 100}%` }} />
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secundario" type="button" disabled={at === 1} onClick={() => moveTour(-1)}>
              Anterior
            </Button>
            <Button type="button" onClick={next}>
              {last ? "Concluir" : "Próximo"}
            </Button>
          </div>
          <div className="mt-1 -mb-2 flex justify-between text-sm">
            <button type="button" onClick={skipTour} className="min-h-11 text-zinc-300 hover:text-zinc-100">
              Pular tour
            </button>
            <button type="button" onClick={pauseTour} className="min-h-11 font-medium text-amber-300 hover:text-amber-200">
              Continuar depois
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
