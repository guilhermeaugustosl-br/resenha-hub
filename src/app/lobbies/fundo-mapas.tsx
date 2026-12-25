"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FUNDOS, clipeDaCena, fundoDoMapa } from "./fundos";

/** Tempo de cada cenário, e quanto antes da troca o próximo é baixado. */
const TROCA = 6_000;
const ANTES = 3_000;
/** Quanto a troca espera um clipe começar antes de usar a foto da cena. */
const PACIENCIA = 1_500;

type Cena = { mapa: string; clipe?: string; entrou: boolean };
type Conexao = { saveData?: boolean; effectiveType?: string };

const conexao = () => (navigator as Navigator & { connection?: Conexao }).connection;

/** Sem rodízio: quem pede menos movimento ou economia de dados fica com o primeiro cenário. */
const parado = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches ||
  conexao()?.saveData === true;

/** Internet lenta fica nas fotos. Navegador que não informa a conexão (iPhone) tenta o clipe. */
const redeBoa = () => (conexao()?.effectiveType ?? "4g") === "4g";

/** Foto: pronta para pintar. Clipe: já tocando. */
async function pronta(el: HTMLImageElement | HTMLVideoElement | null) {
  if (!el) return false;
  const inicio = el instanceof HTMLVideoElement ? el.play() : el.decode();
  const limite = new Promise<boolean>((fim) => {
    if (el instanceof HTMLVideoElement) setTimeout(() => fim(false), PACIENCIA);
  });
  return Promise.race([inicio.then(() => true, () => false), limite]);
}

/**
 * Voos pelos mapas e cenas de jogo atrás da lista de lobbies e da sala, trocando sozinhos. É decoração: não indica o mapa de
 * nenhum lobby. O primeiro já vem do servidor, no fundo do body (`.ambiente`, globals.css); os
 * seguintes entram por cima dele. São no máximo duas cenas na página, e só a próxima é baixada.
 * Cada cena é um clipe mudo; se ele não tocar (iPhone com pouca bateria, rede ruim), vale a foto.
 */
export function FundoMapas({ inicio }: { inicio: number }) {
  // Fica com o valor da chegada: a lista se atualiza sozinha e não pode trocar o cenário junto.
  const [primeiro] = useState(inicio);
  const [cenas, setCenas] = useState<Cena[]>([]);
  const proxima = useRef<HTMLImageElement & HTMLVideoElement>(null);

  useEffect(() => {
    // A primeira cena é a que já está na tela, agora em movimento.
    let vez = primeiro - 1;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let vivo = true;
    let clipes = redeBoa();

    const espera = (fn: () => void, ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(fn, ms);
    };
    const prepara = () => {
      vez = (vez + 1) % FUNDOS.length;
      const mapa = FUNDOS[vez];
      const clipe = clipes ? clipeDaCena(mapa, matchMedia(fundoDoMapa(mapa).telaEmPe).matches) : undefined;
      setCenas((c) => [...c.filter((x) => x.entrou).slice(-1), { mapa, clipe, entrou: false }]);
      espera(mostra, ANTES);
    };
    const mostra = async () => {
      // Só troca com a cena pronta. Se a foto falhou, tenta a seguinte e fica na atual.
      const el = proxima.current;
      const ok = await pronta(el);
      if (!vivo || document.hidden) return;
      if (!ok && el instanceof HTMLVideoElement) {
        // Se um clipe não tocou, os outros também não vão: o resto da visita segue com as fotos.
        clipes = false;
        setCenas((c) => c.map((x) => (x.entrou ? x : { ...x, clipe: undefined })));
        espera(mostra, PACIENCIA);
        return;
      }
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
            {cenas.map(({ mapa, clipe, entrou }) => {
              const f = fundoDoMapa(mapa);
              const ref = entrou ? undefined : proxima;
              return (
                <div key={mapa} className="cena" data-mapa={mapa} data-entrou={entrou || undefined}>
                  {clipe ? (
                    <video ref={ref} src={clipe} muted playsInline preload="auto" disablePictureInPicture disableRemotePlayback />
                  ) : (
                    <picture>
                      <source media={f.telaEmPe} srcSet={f.emPe} />
                      <img ref={ref} src={f.largo} alt="" decoding="async" fetchPriority="low" />
                    </picture>
                  )}
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
