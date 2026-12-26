"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Com mouse, a mira do cartaz acompanha o ponteiro dentro da abertura e o boneco se afasta um pouco dela: dá
 * profundidade e só se mexe porque a pessoa se mexeu. No toque e com "reduzir movimento", fica parada.
 */
export function Mira({ trecho, className, children }: { trecho: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const area = document.getElementById(trecho);
    if (!el || !area || !matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
    const alvo = { x: 0, y: 0 };
    const agora = { x: 0, y: 0 };
    let quadro = 0;
    let antes = 0;
    const anda = (t: number) => {
      const passo = 1 - Math.exp(-Math.min(t - antes, 50) / 120);
      antes = t;
      agora.x += (alvo.x - agora.x) * passo;
      agora.y += (alvo.y - agora.y) * passo;
      el.style.setProperty("--mx", agora.x.toFixed(3));
      el.style.setProperty("--my", agora.y.toFixed(3));
      quadro = Math.hypot(alvo.x - agora.x, alvo.y - agora.y) > 0.002 ? requestAnimationFrame(anda) : 0;
    };
    const vai = (x: number, y: number) => {
      alvo.x = x;
      alvo.y = y;
      if (quadro) return;
      antes = performance.now();
      quadro = requestAnimationFrame(anda);
    };
    const mexe = (e: PointerEvent) => vai((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    const sai = () => vai(0, 0);
    area.addEventListener("pointermove", mexe, { passive: true });
    area.addEventListener("pointerleave", sai);
    return () => {
      cancelAnimationFrame(quadro);
      area.removeEventListener("pointermove", mexe);
      area.removeEventListener("pointerleave", sai);
    };
  }, [trecho]);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
