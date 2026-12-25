"use client";

import { fallbackFor, nextStack, showBack } from "@/lib/back-nav";
import { usePathname, useRouter } from "next/navigation";
import { useLayoutEffect } from "react";

/** Páginas visitadas nesta aba (vive enquanto a aba não recarrega). */
let stack: string[] = [];
/** A troca de página veio do voltar/avançar do navegador? */
let popPending = false;
/** O aparelho já mostrou a página deslizando (voltar com o dedo)? */
let gesto = false;
/** Avisa a animação do "Voltar" que a página anterior chegou. */
let chegou: (() => void) | undefined;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", (e) => {
    popPending = true;
    gesto = e.hasUAVisualTransition === true;
  });
}

/** Volta com a página atual saindo para a direita. Sem suporte no navegador, só volta. */
function voltaAnimando(volta: () => void) {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return volta();
  const html = document.documentElement;
  // Toque duplo: a primeira volta ainda está acontecendo.
  if (html.dataset.voltando) return;
  html.dataset.voltando = "sai";
  const troca = document.startViewTransition(
    () =>
      new Promise<void>((fim) => {
        chegou = fim;
        // A tela fica parada enquanto espera: se a página demorar, segue sem ela.
        setTimeout(() => {
          if (chegou === fim) chegou = undefined;
          fim();
        }, 400);
        volta();
      }),
  );
  troca.ready.catch(() => {});
  troca.finished.catch(() => {}).finally(() => delete html.dataset.voltando);
}

/**
 * "← Voltar" no topo das páginas internas. Se a pessoa veio de outra página do
 * site, volta exatamente para ela (com rolagem e filtros); se abriu o link
 * direto, vai para a página "de cima".
 */
export function BackButton() {
  const path = usePathname();
  const router = useRouter();

  // Antes de pintar: com a troca animada, o `useEffect` só roda no fim dela, e um toque rápido no "Voltar" achava a pilha velha.
  useLayoutEffect(() => {
    stack = nextStack(stack, path, popPending);
    popPending = false;
    // Nome diferente na saída e na chegada: cada página fica na própria rolagem, uma não persegue a outra.
    if (chegou) document.documentElement.dataset.voltando = "chega";
    // Quem voltou com o dedo já viu a página chegar: a entrada dela não roda de novo (piscava). No botão, desliza inteira.
    if (gesto || chegou) {
      for (const a of document.getAnimations()) {
        const alvo = (a.effect as KeyframeEffect | null)?.target;
        if (alvo?.closest("main") && a.effect?.getComputedTiming().iterations !== Infinity) a.finish();
      }
    }
    gesto = false;
    chegou?.();
    chegou = undefined;
  }, [path]);

  if (!showBack(path)) return null;

  function goBack() {
    // A pilha já tem a página atual no topo; se há outra embaixo, é do site.
    if (stack.length > 1 && stack[stack.length - 1] === path) voltaAnimando(() => router.back());
    else router.push(fallbackFor(path));
  }

  return (
    <button
      type="button"
      onClick={goBack}
      className="voltar -mt-2 mb-1 -ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-controle px-1 text-sm text-zinc-400 transition-colors hover:text-zinc-100 focus-visible:outline-2 focus-visible:outline-amber-500"
    >
      <svg aria-hidden viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
        <path d="M12.5 4.5 7 10l5.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Voltar
    </button>
  );
}
