"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Logo } from "@/components/logo";
import { Button, ButtonLink } from "@/components/ui";
import { NOVIDADES, type Novidade } from "@/lib/novidades";

const FIM = NOVIDADES.length - 1;
/** Quanto uma imagem fica na tela. Vídeo passa quando acaba. */
const PARADA = 7000;

const semMovimento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function Midia({ item, ativa, tocando, acabou }: { item: Novidade; ativa: boolean; tocando: boolean; acabou: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const src = `/novidades/midia/${item.id}`;

  useEffect(() => {
    if (!ativa && video.current) video.current.currentTime = 0;
  }, [ativa]);
  useEffect(() => {
    // Navegador que não deixa tocar sozinho (economia de bateria) fica no primeiro quadro.
    if (ativa && tocando) video.current?.play().catch(() => {});
    else video.current?.pause();
  }, [ativa, tocando]);

  const classe = "size-full rounded-cartao bg-zinc-900 object-cover";
  if (item.video) {
    return (
      <video
        ref={video}
        src={`${src}.mp4`}
        poster={`${src}.webp`}
        muted
        playsInline
        preload={ativa ? "auto" : "metadata"}
        onEnded={acabou}
        aria-label={item.titulo}
        className={classe}
      />
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- já vem no tamanho e no formato certos.
  return <img src={`${src}.webp`} alt="" draggable={false} className={classe} />;
}

const Icone = ({ d }: { d: string }) => (
  <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-6">
    <path d={d} />
  </svg>
);

const REDONDO =
  "aperta flex size-11 shrink-0 items-center justify-center rounded-full text-zinc-200 transition-colors hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-amber-500 disabled:opacity-30";

/**
 * As novidades como um story: passa sozinho, com o dedo, com as setas ou pelas bolinhas. A fila é uma rolagem
 * comum do navegador que para em cada item. Só o item da vez e os vizinhos baixam imagem ou vídeo.
 */
export function Story() {
  const fila = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [tocando, setTocando] = useState(true);
  const atual = useRef(0);

  const marca = useCallback((n: number) => {
    if (n === atual.current) return;
    atual.current = n;
    setI(n);
    history.replaceState(null, "", n ? `#${NOVIDADES[n].id}` : location.pathname);
  }, []);

  const vai = useCallback(
    (n: number) => {
      const el = fila.current;
      if (!el || n < 0 || n > FIM) return;
      const perto = Math.abs(n - atual.current) === 1;
      marca(n);
      el.scrollTo({ left: n * el.clientWidth, behavior: perto && !semMovimento() ? "smooth" : "instant" });
    },
    [marca],
  );
  const proxima = useCallback(() => vai(atual.current + 1), [vai]);

  // Link direto para um item, e quem pediu menos movimento começa em pausa.
  useEffect(() => {
    const abre = () => vai(Math.max(0, NOVIDADES.findIndex((n) => `#${n.id}` === location.hash)));
    abre();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só o navegador sabe; no servidor começa tocando.
    if (semMovimento()) setTocando(false);
    addEventListener("hashchange", abre);
    return () => removeEventListener("hashchange", abre);
  }, [vai]);

  // Passou com o dedo: vale o item em que a fila parou. Mudou o tamanho da tela: continua no mesmo.
  useEffect(() => {
    const el = fila.current!;
    let espera = 0;
    const rolou = () => {
      clearTimeout(espera);
      // Largura zero: a página ainda está escondida, chegando.
      espera = window.setTimeout(() => el.clientWidth && marca(Math.min(FIM, Math.round(el.scrollLeft / el.clientWidth))), 90);
    };
    const tamanho = new ResizeObserver(() => el.scrollTo({ left: atual.current * el.clientWidth, behavior: "instant" }));
    el.addEventListener("scroll", rolou, { passive: true });
    tamanho.observe(el);
    return () => {
      clearTimeout(espera);
      el.removeEventListener("scroll", rolou);
      tamanho.disconnect();
    };
  }, [marca]);

  useEffect(() => {
    if (!tocando || NOVIDADES[i].video || i === FIM) return;
    // Aba escondida não anda.
    const t = setInterval(() => !document.hidden && proxima(), PARADA);
    return () => clearInterval(t);
  }, [i, tocando, proxima]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      vai(atual.current + (e.key === "ArrowRight" ? 1 : -1));
    };
    addEventListener("keydown", tecla);
    return () => removeEventListener("keydown", tecla);
  }, [vai]);

  return (
    <section data-tela-cheia aria-roledescription="carrossel" aria-label="Novidades do RESENHA HUB" className="fixed inset-0 flex h-dvh flex-col bg-zinc-950 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <h1 className="sr-only">Novidades do RESENHA HUB</h1>
      <div className="mx-auto flex w-full max-w-5xl items-center gap-2 px-4 py-2">
        <Link href="/" className="aperta mr-auto" aria-label="RESENHA HUB, página inicial">
          <Logo />
        </Link>
        <span aria-hidden className="text-sm text-zinc-300 tabular-nums">
          {i + 1} de {NOVIDADES.length}
        </span>
        <Link href="/" aria-label="Fechar novidades" className={`${REDONDO} -mr-2`}>
          <Icone d="M6 6l12 12M18 6 6 18" />
        </Link>
      </div>

      <div ref={fila} tabIndex={-1} className="flex min-h-0 flex-1 snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto overflow-y-hidden overscroll-x-contain outline-none">
        {NOVIDADES.map((n, j) => (
          <article
            key={n.id}
            aria-roledescription="item"
            aria-label={`${j + 1} de ${NOVIDADES.length}`}
            inert={j !== i}
            className="flex h-full w-full shrink-0 snap-center snap-always flex-col gap-3 px-4 md:flex-row md:items-center md:justify-center md:gap-12"
          >
            {/* Toque como nos stories: na beirada esquerda volta, no resto avança. As setas embaixo fazem o mesmo. */}
            <div
              onClick={(e) => {
                const { left, width } = e.currentTarget.getBoundingClientRect();
                vai(j + (e.clientX < left + width * 0.3 ? -1 : 1));
              }}
              className="flex min-h-0 flex-1 items-center justify-center [container-type:size] md:h-full md:max-w-lg md:justify-end"
            >
              <div className="aspect-[1080/1480] w-[min(100cqw,calc(100cqh*1080/1480))] cursor-pointer select-none">
                {Math.abs(j - i) <= 1 && <Midia item={n} ativa={j === i} tocando={tocando} acabou={proxima} />}
              </div>
            </div>
            <div className="mx-auto flex min-h-31 w-full max-w-md flex-col gap-1.5 text-center md:mx-0 md:w-80 md:text-left">
              <h2 className="font-display text-2xl leading-tight font-bold text-balance text-amber-400 uppercase md:text-4xl md:leading-tight">{n.titulo}</h2>
              <p className="text-base leading-snug text-balance text-zinc-200 md:text-xl md:leading-snug">{n.texto}</p>
              {j === FIM && (
                <div className="mt-1.5 flex justify-center gap-2 md:justify-start">
                  <ButtonLink href="/">Abrir o site</ButtonLink>
                  <Button variant="secundario" onClick={() => vai(0)}>
                    Ver de novo
                  </Button>
                </div>
              )}
            </div>
          </article>
        ))}
      </div>

      <div className="mx-auto flex w-full max-w-xl items-center gap-1 px-2 py-2">
        <button type="button" aria-label="Anterior" disabled={i === 0} onClick={() => vai(i - 1)} className={REDONDO}>
          <Icone d="M15 5l-7 7 7 7" />
        </button>
        {/* As bolinhas são o desenho de um controle só: tantos botões não caberiam no dedo. Dá para tocar ou arrastar. */}
        <div className="relative flex h-11 min-w-0 flex-1 items-center rounded-full has-focus-visible:outline-2 has-focus-visible:outline-amber-500">
          <div aria-hidden className="flex w-full items-center justify-between px-1">
            {NOVIDADES.map((n, j) => (
              <span key={n.id} className={`size-1.5 rounded-full transition-[scale,background-color] duration-200 ${j === i ? "scale-170 bg-amber-500" : j < i ? "bg-zinc-400" : "bg-zinc-700"}`} />
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={FIM}
            value={i}
            onChange={(e) => vai(+e.target.value)}
            aria-label="Escolher novidade"
            aria-valuetext={`${i + 1} de ${NOVIDADES.length}: ${NOVIDADES[i].titulo}`}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </div>
        <button type="button" aria-label={tocando ? "Pausar" : "Continuar"} onClick={() => setTocando(!tocando)} className={REDONDO}>
          <Icone d={tocando ? "M9 6v12M15 6v12" : "M8 5l11 7-11 7z"} />
        </button>
        <button type="button" aria-label="Próxima" disabled={i === FIM} onClick={proxima} className={REDONDO}>
          <Icone d="M9 5l7 7-7 7" />
        </button>
      </div>
    </section>
  );
}
