"use client";

import { useEffect, useRef, type ComponentProps } from "react";

/**
 * Segura as animações de entrada do que está mais abaixo na página até a pessoa rolar até lá.
 * Já visível na chegada (ou sem JavaScript), anima junto com a página. Só roda uma vez. CSS em `[data-espera]`.
 */
export function AoVer(props: ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || el.getBoundingClientRect().top < innerHeight * 0.75) return;
    el.dataset.espera = "";
    const visto = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        delete el.dataset.espera;
        visto.disconnect();
      },
      // Quando o topo passa de três quartos da tela.
      { rootMargin: "0px 0px -25% 0px" },
    );
    visto.observe(el);
    return () => {
      visto.disconnect();
      delete el.dataset.espera;
    };
  }, []);
  return <div ref={ref} data-ao-ver {...props} />;
}
