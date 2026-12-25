"use client";

import { fallbackFor, nextStack, showBack } from "@/lib/back-nav";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

/** Páginas visitadas nesta aba (vive enquanto a aba não recarrega). */
let stack: string[] = [];
/** A troca de página veio do voltar/avançar do navegador? */
let popPending = false;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    popPending = true;
  });
}

/**
 * "← Voltar" no topo das páginas internas. Se a pessoa veio de outra página do
 * site, volta exatamente para ela (com rolagem e filtros); se abriu o link
 * direto, vai para a página "de cima".
 */
export function BackButton() {
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    stack = nextStack(stack, path, popPending);
    popPending = false;
  }, [path]);

  if (!showBack(path)) return null;

  function goBack() {
    // A pilha já tem a página atual no topo; se há outra embaixo, é do site.
    if (stack.length > 1 && stack[stack.length - 1] === path) router.back();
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
