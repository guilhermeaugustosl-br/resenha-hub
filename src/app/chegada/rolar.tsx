"use client";

import { useEffect, useRef, useState, type ComponentProps, type MouseEvent } from "react";
import { usePathname } from "next/navigation";
import { navLinkClass } from "@/components/nav-link";

/** Rola até o trecho em vez de pular, e leva o foco junto: o próximo Tab continua dali. */
function rolaAte(e: MouseEvent<HTMLAnchorElement>, id: string) {
  const alvo = document.getElementById(id);
  // Abrir em outra aba continua sendo do navegador.
  if (!alvo || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  const menos = matchMedia("(prefers-reduced-motion: reduce)").matches;
  alvo.tabIndex = -1;
  alvo.focus({ preventScroll: true });
  alvo.scrollIntoView({ behavior: menos ? "instant" : "smooth", block: "start" });
  history.replaceState(null, "", `#${id}`);
}

export function LinkTrecho({ para, ...props }: Omit<ComponentProps<"a">, "href" | "onClick"> & { para: string }) {
  return <a href={`#${para}`} onClick={(e) => rolaAte(e, para)} {...props} />;
}

const TRECHOS = [
  ["experimente", "Testar"],
  ["detalhes", "Como funciona"],
  ["rogue", "RØGUE"],
  ["duvidas", "Dúvidas"],
] as const;

/** No computador, o topo da página de chegada leva a cada trecho, e o risco dourado mostra em qual a pessoa está. */
export function MenuChegada() {
  const naChegada = usePathname() === "/";
  const lista = useRef<HTMLElement>(null);
  const [atual, setAtual] = useState<string | null>(null);
  const [risco, setRisco] = useState({ x: 0, largura: 0 });

  useEffect(() => {
    if (!naChegada) return;
    const naLinha = new Set<string>();
    // Vale o trecho que cruza o meio da tela.
    const visto = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) naLinha[e.isIntersecting ? "add" : "delete"](e.target.id);
        const id = [...naLinha].at(-1) ?? null;
        setAtual(id);
        const link = id && lista.current?.querySelector<HTMLElement>(`[href="#${id}"]`);
        if (link) setRisco({ x: link.offsetLeft, largura: link.offsetWidth });
      },
      { rootMargin: "-45% 0px -54% 0px" },
    );
    for (const [id] of TRECHOS) {
      const el = document.getElementById(id);
      if (el) visto.observe(el);
    }
    return () => visto.disconnect();
  }, [naChegada]);

  if (!naChegada) return null;
  return (
    <nav ref={lista} aria-label="Nesta página" className="relative mr-3 hidden items-center gap-5 md:flex lg:gap-7">
      {TRECHOS.map(([id, nome]) => (
        <LinkTrecho
          key={id}
          para={id}
          aria-current={atual === id ? "location" : undefined}
          className={`${navLinkClass(false)} ${atual === id ? "text-amber-400!" : ""} active:text-amber-300`}
        >
          {nome}
        </LinkTrecho>
      ))}
      <span
        aria-hidden
        style={{ transform: `translateX(${risco.x}px) scaleX(${risco.largura})` }}
        className={`absolute bottom-0 left-0 h-0.5 w-px origin-left bg-amber-500 transition-[transform,opacity] duration-300 ease-saida motion-reduce:transition-none ${atual ? "" : "opacity-0"}`}
      />
    </nav>
  );
}
