"use client";

import { useEffect, useRef, type ComponentProps } from "react";

/** Quando o navegador voltou ou avançou pela última vez. */
let voltouEm = -Infinity;
if (typeof window !== "undefined") window.addEventListener("popstate", () => (voltouEm = performance.now()));

/** Só o que agrupa outros blocos é aberto; o resto surge inteiro. */
const GRUPO = /^(DIV|SECTION|ARTICLE|UL|OL|LI|DL|FORM|FIELDSET|TABLE|TBODY)$/;

/** Os cartões, linhas e títulos da página: desce nos grupos até achar peças que cabem na tela. */
function blocos(pai: Element, feitos: WeakSet<Element>, achados: HTMLElement[] = []) {
  for (const el of pai.children as HTMLCollectionOf<HTMLElement>) {
    // `AoVer` tem a própria entrada; `data-sem-surgir` são as telas com relógio.
    if (feitos.has(el) || el.matches("[data-ao-ver], [data-sem-surgir]")) continue;
    const { height } = el.getBoundingClientRect();
    const { display, position, borderTopLeftRadius } = getComputedStyle(el);
    if (!height || display === "inline" || (position !== "static" && position !== "relative")) continue;
    const abre = !!el.querySelector("[data-sem-surgir]");
    // Cartão (canto arredondado) surge inteiro, a não ser que seja maior que a tela.
    const cartao = borderTopLeftRadius !== "0px";
    const lista = el.childElementCount > 1 && !cartao && (display === "grid" || /^[UO]L$/.test(el.tagName));
    if (el.childElementCount && GRUPO.test(el.tagName) && (abre || lista || height > innerHeight * (cartao ? 0.9 : 0.4))) blocos(el, feitos, achados);
    else achados.push(el);
  }
  return achados;
}

/**
 * O conteúdo de toda página surge conforme a pessoa rola. O que já está na tela na chegada não muda, e quem
 * volta encontra a página como deixou. Sem JavaScript, tudo aparece normal. CSS em `[data-surgir]`.
 */
export function Surgir(props: ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const raiz = ref.current;
    if (!raiz || performance.now() - voltouEm < 1500 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const feitos = new WeakSet<Element>();
    const esperando = new Set<HTMLElement>();
    const visto = new IntersectionObserver(
      (entradas) => {
        let vez = 0;
        for (const { isIntersecting, target } of entradas) {
          if (!isIntersecting) continue;
          const el = target as HTMLElement;
          // O que chega junto entra em fila; a espera para de crescer no quarto.
          el.style.setProperty("--fila", `${Math.min(vez++, 3) * 40}ms`);
          el.dataset.surgir = "ja";
          esperando.delete(el);
          visto.unobserve(el);
        }
      },
      // Um pouco depois de entrar por baixo; no celular, já acima do menu fixo. O que ficou para trás num pulo (link
      // para o meio da página) também conta como visto. O rodapé é mais alto que essa faixa: nada fica preso no fim.
      { rootMargin: `100000px 0px -${innerWidth < 768 ? 130 : 90}px 0px` },
    );
    const procura = () => {
      for (const el of blocos(raiz, feitos)) {
        feitos.add(el);
        if (el.getBoundingClientRect().top < innerHeight) continue;
        el.dataset.surgir = "espera";
        esperando.add(el);
        visto.observe(el);
      }
    };
    procura();
    // A página de verdade chega depois do esqueleto, e as telas ao vivo ganham cartões.
    let quadro = 0;
    const chegou = new MutationObserver(() => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(procura);
    });
    chegou.observe(raiz, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(quadro);
      chegou.disconnect();
      visto.disconnect();
      for (const el of esperando) delete el.dataset.surgir;
    };
  }, []);
  return <div ref={ref} {...props} />;
}
