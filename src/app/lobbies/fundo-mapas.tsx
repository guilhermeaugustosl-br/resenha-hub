"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FUNDOS, fundoDoMapa } from "./fundos";

/** Tempo de cada cenário, e quanto antes da troca o próximo é baixado. */
const TROCA = 6_000;
const ANTES = 3_000;

type Cena = { mapa: string; entrou: boolean };

/** Sem rodízio: quem pede menos movimento ou economia de dados fica com o primeiro cenário. */
const parado = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches ||
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/**
 * Mapas e cenas de jogo atrás da lista de lobbies, trocando sozinhos. É decoração: não indica o mapa de
 * nenhum lobby. O primeiro já vem do servidor, no fundo do body (`.ambiente`, globals.css); os
 * seguintes entram por cima dele. São no máximo duas imagens na página, e só a próxima é baixada.
 */
export function FundoMapas({ inicio }: { inicio: number }) {
  // Fica com o valor da chegada: a lista se atualiza sozinha e não pode trocar o cenário junto.
  const [primeiro] = useState(inicio);
  const [cenas, setCenas] = useState<Cena[]>([]);
  const proxima = useRef<HTMLImageElement>(null);

  useEffect(() => {
    let vez = primeiro;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let vivo = true;

    const espera = (fn: () => void, ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(fn, ms);
    };
    const prepara = () => {
      vez = (vez + 1) % FUNDOS.length;
      const mapa = FUNDOS[vez];
      setCenas((c) => [...c.filter((x) => x.entrou).slice(-1), { mapa, entrou: false }]);
      espera(mostra, ANTES);
    };
    const mostra = async () => {
      // Só troca com a imagem pronta para pintar. Se ela falhou, tenta a seguinte e fica na atual.
      const ok = await proxima.current?.decode().then(() => true, () => false);
      if (!vivo || document.hidden) return;
      if (ok) setCenas((c) => c.map((x) => ({ ...x, entrou: true })));
      espera(prepara, TROCA - ANTES);
    };
    // Aba escondida ou menos movimento: para tudo. Na volta, o cenário atual ganha o tempo inteiro.
    const liga = () => {
      clearTimeout(timer);
      if (!document.hidden && !parado()) espera(proxima.current ? mostra : prepara, TROCA - ANTES);
    };

    const menos = matchMedia("(prefers-reduced-motion: reduce)");
    liga();
    document.addEventListener("visibilitychange", liga);
    menos.addEventListener("change", liga);
    return () => {
      vivo = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", liga);
      menos.removeEventListener("change", liga);
    };
  }, [primeiro]);

  const base = fundoDoMapa(FUNDOS[primeiro]);
  return (
    <>
      <style>{`body:has(.ambiente)::after{--ambiente:url(${base.largo})}@media ${base.telaEmPe}{body:has(.ambiente)::after{--ambiente:url(${base.emPe})}}`}</style>
      {cenas.length > 0 &&
        createPortal(
          <div className="cenarios" aria-hidden data-testid="cenarios">
            {cenas.map(({ mapa, entrou }) => {
              const f = fundoDoMapa(mapa);
              return (
                <picture key={mapa} data-mapa={mapa} data-entrou={entrou || undefined}>
                  <source media={f.telaEmPe} srcSet={f.emPe} />
                  <img ref={entrou ? undefined : proxima} src={f.largo} alt="" decoding="async" fetchPriority="low" />
                </picture>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
