"use client";

import { useEffect, useState } from "react";
import { ButtonLink } from "@/components/ui";

/** No celular, o "Pedir acesso" acompanha a leitura. Some onde a página já mostra o mesmo botão e durante a demonstração, que tem os seus. */
export function BarraAcesso() {
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    const naTela = new Set<Element>();
    const visto = new IntersectionObserver((entradas) => {
      for (const e of entradas) naTela[e.isIntersecting ? "add" : "delete"](e.target);
      setVisivel(naTela.size === 0);
    });
    for (const id of ["abertura", "experimente", "convite"]) {
      const el = document.getElementById(id);
      if (el) visto.observe(el);
    }
    return () => visto.disconnect();
  }, []);
  return (
    <div
      inert={!visivel}
      className={`fixed inset-x-0 bottom-0 z-30 border-t border-zinc-800 bg-zinc-950 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] transition-transform duration-200 ease-saida motion-reduce:transition-none md:hidden ${visivel ? "" : "translate-y-full"}`}
    >
      <ButtonLink href="/pedir-acesso" className="w-full">
        Pedir acesso
      </ButtonLink>
    </div>
  );
}
