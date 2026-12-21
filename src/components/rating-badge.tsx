"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { faixaRating } from "@/lib/rating-faixas";

/**
 * Dica que abre ao passar o mouse, focar ou tocar. Fica em posição fixa na
 * tela para não ser cortada por tabelas que rolam de lado.
 */
export function Dica({ conteudo, children, className = "" }: { conteudo: ReactNode; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; abaixo: boolean } | null>(null);
  const abrir = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    // Centro na horizontal, sem sair da tela (a dica tem até 240px); abre embaixo se não couber em cima.
    const meia = 128;
    const x = Math.min(Math.max(r.left + r.width / 2, meia), Math.max(meia, window.innerWidth - meia));
    const abaixo = r.top < 80;
    setPos({ x, y: abaixo ? r.bottom + 8 : r.top - 8, abaixo });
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
      {pos && (
        <span
          role="tooltip"
          style={{ left: pos.x, top: pos.y }}
          className={`pointer-events-none fixed z-50 w-max max-w-60 -translate-x-1/2 ${pos.abaixo ? "" : "-translate-y-full"} rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-left text-xs font-normal normal-case tracking-normal whitespace-normal text-zinc-300 shadow-lg`}
        >
          {conteudo}
        </span>
      )}
    </span>
  );
}

const dec2 = (v: number) => v.toFixed(2).replace(".", ",");

/** Rating da partida com a cor da faixa, barrinha embaixo e dica com o nome e o intervalo. */
export function RatingBadge({ value, size = "sm" }: { value: number | null; size?: "sm" | "lg" }) {
  if (value === null) return <span className="text-zinc-600">–</span>;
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
          className={`relative inline-flex flex-col items-center overflow-hidden rounded font-display font-bold tabular-nums ${f.fundo} ${f.texto} ${
            grande ? "px-3 pt-1 pb-1.5 text-4xl" : "px-1.5 pt-0.5 pb-1 text-sm"
          }`}
          aria-label={`Rating ${dec2(value)}, ${f.nome}`}
        >
          {dec2(value)}
          <span aria-hidden className={`absolute bottom-0 left-1/2 -translate-x-1/2 rounded-full ${f.barra} ${grande ? "h-1 w-2/3" : "h-0.5 w-1/2"}`} />
        </span>
        {f.estrela && <span aria-hidden className={`text-orange-400 ${grande ? "text-2xl" : "text-xs"}`}>★</span>}
      </span>
    </Dica>
  );
}
