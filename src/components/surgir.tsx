"use client";

import { useEffect, useRef, type ComponentProps } from "react";

/** Quando o navegador voltou ou avançou pela última vez. */
let voltouEm = -Infinity;
export const voltouAgora = () => performance.now() - voltouEm < 1500;
if (typeof window !== "undefined") window.addEventListener("popstate", () => (voltouEm = performance.now()));

/** De quantos pixels abaixo cada bloco vem. O mesmo valor está no CSS. */
const SOBE = 72;

/** Por onde os blocos entram: a borda de baixo ou, no celular, o menu fixo. */
const entrada = () => innerHeight - (innerWidth < 768 ? 72 : 0);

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
 * O conteúdo de toda página surge junto com a rolagem: cada bloco aparece aos poucos, na medida em que sobe na tela, e
 * para no meio se a pessoa parar. Depois de inteiro não some mais. O que já está na tela na chegada não muda, e quem
 * volta encontra a página como deixou. Sem JavaScript, tudo aparece normal. CSS em `[data-surgir]`.
 */
export function Surgir(props: ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const raiz = ref.current;
    if (!raiz || voltouAgora() || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const feitos = new WeakSet<Element>();
    /** Quanto de cada bloco já surgiu (0 a 1) e quantos pixels ele espera pelo vizinho da esquerda. */
    const vindo = new Map<HTMLElement, { p: number; fila: number }>();

    const pronto = (el: HTMLElement) => {
      el.dataset.surgir = "pronto";
      el.style.removeProperty("--p");
      vindo.delete(el);
    };

    let quadro = 0;
    let antes = 0;
    const anda = (agora: number) => {
      // Segue a rolagem com um leve atraso: a roda do mouse anda aos saltos, o bloco não.
      const passo = 1 - Math.exp(-Math.min(agora - antes, 50) / 110);
      antes = agora;
      const linha = entrada();
      const falta = document.documentElement.scrollHeight - innerHeight - scrollY;
      const medidas = [...vindo].map(([el, v]) => [el, v, el.getBoundingClientRect(), el.offsetHeight] as const);
      let continua = false;
      for (const [el, v, caixa, altura] of medidas) {
        if (!el.isConnected || caixa.bottom < 0) {
          pronto(el);
          continue;
        }
        const topo = caixa.top - (1 - v.p) * SOBE;
        // Fica inteiro depois de subir quase a própria altura. Perto do fim da página, no que ainda dá para subir.
        const maximo = Math.max(1, (linha - topo + falta) * 0.9);
        const caminho = Math.min(Math.max(altura * 0.8, 160), innerHeight * 0.42);
        const andou = Math.min(1, Math.max(0, (linha - topo - Math.min(v.fila, maximo * 0.2)) / Math.min(caminho, maximo * 0.8)));
        // Só vai para a frente: descer de novo não apaga o que já apareceu. A curva freia no fim.
        const alvo = Math.max(v.p, 1 - (1 - andou) ** 1.6);
        if (alvo === v.p) continue;
        v.p = alvo - v.p < 0.004 ? alvo : v.p + (alvo - v.p) * passo;
        if (v.p === 1) {
          pronto(el);
          continue;
        }
        el.dataset.surgir = "vindo";
        el.style.setProperty("--p", v.p.toFixed(4));
        continua = true;
      }
      quadro = continua ? requestAnimationFrame(anda) : 0;
    };
    const liga = () => {
      if (quadro || !vindo.size) return;
      antes = performance.now();
      quadro = requestAnimationFrame(anda);
    };

    const procura = () => {
      let topo = NaN;
      let coluna = 0;
      const novos = blocos(raiz, feitos).map((el) => [el, el.getBoundingClientRect().top] as const);
      for (const [el, y] of novos) {
        feitos.add(el);
        coluna = Math.abs(y - topo) < 2 ? coluna + 1 : 0;
        topo = y;
        if (y < entrada()) continue;
        el.dataset.surgir = "espera";
        vindo.set(el, { p: 0, fila: Math.min(coluna, 3) * 36 });
      }
      liga();
    };
    // Quem anda pelo teclado precisa ver onde está, sem ter de rolar mais. No clique não: o bloco pularia
    // debaixo do mouse entre apertar e soltar, e o clique se perdia.
    let apertou = -Infinity;
    const aperta = () => (apertou = performance.now());
    const foco = (e: FocusEvent) => {
      if (performance.now() - apertou < 500) return;
      for (const el of vindo.keys()) if (el.contains(e.target as Node)) pronto(el);
    };
    procura();
    // A página de verdade chega depois do esqueleto, e as telas ao vivo ganham cartões.
    let busca = 0;
    const chegou = new MutationObserver(() => {
      cancelAnimationFrame(busca);
      busca = requestAnimationFrame(procura);
    });
    chegou.observe(raiz, { childList: true, subtree: true });
    raiz.addEventListener("pointerdown", aperta);
    raiz.addEventListener("focusin", foco);
    addEventListener("scroll", liga, { passive: true });
    addEventListener("resize", liga);
    return () => {
      cancelAnimationFrame(quadro);
      cancelAnimationFrame(busca);
      chegou.disconnect();
      raiz.removeEventListener("pointerdown", aperta);
      raiz.removeEventListener("focusin", foco);
      removeEventListener("scroll", liga);
      removeEventListener("resize", liga);
      for (const el of vindo.keys()) pronto(el);
    };
  }, []);
  return <div ref={ref} {...props} />;
}
