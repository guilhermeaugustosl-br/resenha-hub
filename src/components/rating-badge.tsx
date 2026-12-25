"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { faixaRating } from "@/lib/rating-faixas";

/**
 * Dica que abre ao passar o mouse, focar ou tocar: uma caixa colada no
 * elemento, com setinha. Vai para o <body> (portal) e fica em posição fixa:
 * dentro de um bloco animado (transform) o "fixed" passava a contar a partir
 * desse bloco e a dica aparecia longe do elemento.
 */
/** Largura fixa da caixa da dica, em px. */
const LARGURA = 220;

export function Dica({ conteudo, children, className = "" }: { conteudo: ReactNode; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; abaixo: boolean; seta: number } | null>(null);
  const abrir = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    // Centro na horizontal, sem sair da tela (a dica tem até 240px); abre embaixo se não couber em cima.
    const meia = LARGURA / 2 + 8;
    const x = Math.min(Math.max(r.left + r.width / 2, meia), Math.max(meia, window.innerWidth - meia));
    const abaixo = r.top < 120;
    setPos({ x, y: abaixo ? r.bottom + 10 : r.top - 10, abaixo, seta: Math.max(-(LARGURA / 2 - 14), Math.min(LARGURA / 2 - 14, r.left + r.width / 2 - x)) });
  };
  const fechar = () => setPos(null);
  const aberta = pos !== null;
  // Rolar a página tira a dica do lugar: fecha.
  useEffect(() => {
    if (!aberta) return;
    window.addEventListener("scroll", fechar, true);
    window.addEventListener("resize", fechar);
    return () => {
      window.removeEventListener("scroll", fechar, true);
      window.removeEventListener("resize", fechar);
    };
  }, [aberta]);
  return (
    <span
      ref={ref}
      tabIndex={0}
      onMouseEnter={abrir}
      onMouseLeave={fechar}
      onFocus={abrir}
      onBlur={fechar}
      // Toque no celular: abre (o foco já abre; tocar fora tira o foco e fecha).
      onClick={abrir}
      className={`inline-flex cursor-help outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60 ${className}`}
    >
      {children}
      {pos &&
        createPortal(
          <span
            role="tooltip"
            style={{ left: pos.x, top: pos.y, width: LARGURA }}
            className={`pointer-events-none fixed z-[100] block -translate-x-1/2 ${pos.abaixo ? "" : "-translate-y-full"} rounded-md border border-zinc-700 bg-zinc-900 p-3 text-left text-xs leading-snug font-normal normal-case tracking-normal whitespace-normal text-zinc-300 shadow-xl shadow-black/50`}
          >
            {conteudo}
            <span
              aria-hidden
              style={{ left: `calc(50% + ${pos.seta}px)` }}
              className={`absolute size-2.5 -translate-x-1/2 rotate-45 border-zinc-700 bg-zinc-900 ${
                pos.abaixo ? "-top-[6px] border-t border-l" : "-bottom-[6px] border-r border-b"
              }`}
            />
          </span>,
          document.body,
        )}
    </span>
  );
}

const dec2 = (v: number) => v.toFixed(2).replace(".", ",");

/** Rating da partida com a cor da faixa, barrinha embaixo e dica com o nome e o intervalo. */
export function RatingBadge({ value, size = "sm" }: { value: number | null; size?: "sm" | "lg" }) {
  if (value === null) return <span className="text-zinc-400">–</span>;
  const f = faixaRating(value);
  const grande = size === "lg";
  return (
    <Dica
      conteudo={
        <>
          <span className={`block font-semibold ${f.texto}`}>{f.nome}</span>
          <span className="text-zinc-400">{f.intervalo}</span>
        </>
      }
    >
      <span className="inline-flex items-center gap-1">
        <span
          className={`relative inline-flex flex-col items-center overflow-hidden rounded-controle font-display leading-tight font-bold tabular-nums ${f.fundo} ${f.texto} ${
            grande ? "px-3 pt-1 pb-2.5 text-[1.75rem]" : "px-2 pt-0.5 pb-1.5 text-base"
          }`}
          aria-label={`Rating ${dec2(value)}, ${f.nome}`}
        >
          {dec2(value)}
          <span aria-hidden className={`absolute left-1/2 -translate-x-1/2 -skew-x-[14deg] ${f.barra} ${grande ? "bottom-1.5 h-[3px] w-1/2" : "bottom-1 h-0.5 w-1/2"}`} />
        </span>
        {f.estrela && <span aria-hidden className={`text-impacto ${grande ? "text-2xl" : "text-xs"}`}>★</span>}
      </span>
    </Dica>
  );
}
