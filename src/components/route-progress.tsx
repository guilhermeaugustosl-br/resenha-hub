"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

/** Quantas telas de carregamento (loading.tsx) estão na tela agora. */
let activeLoaders = 0;
const LOADER_EVENT = "rh-loader";

/**
 * Colocado nas telas de carregamento: enquanto o esqueleto está aberto,
 * a barra do topo continua correndo; quando a página chega, ela completa.
 */
export function LoadingSignal() {
  useEffect(() => {
    activeLoaders++;
    window.dispatchEvent(new Event(LOADER_EVENT));
    return () => {
      activeLoaders--;
      window.dispatchEvent(new Event(LOADER_EVENT));
    };
  }, []);
  return null;
}

type Phase = "idle" | "loading" | "done";

/** Clique que vai trocar de página dentro do próprio site? */
function isInternalNav(e: MouseEvent): boolean {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  const a = (e.target as Element | null)?.closest?.("a");
  if (!a || a.target === "_blank" || a.hasAttribute("download")) return false;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return false;
  // Mesma página (ou só âncora): não há o que carregar.
  return url.pathname !== location.pathname || url.search !== location.search;
}

function Bar() {
  const path = usePathname();
  const search = useSearchParams().toString();
  const [phase, setPhase] = useState<Phase>("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (!isInternalNav(e)) return;
      clearTimeout(timer.current);
      setPhase("loading");
      // Se a navegação não acontecer (erro, rede), a barra não fica presa.
      timer.current = setTimeout(() => setPhase("idle"), 10_000);
    }
    function onLoader() {
      if (activeLoaders > 0) {
        clearTimeout(timer.current);
        setPhase("loading");
        timer.current = setTimeout(() => setPhase("idle"), 15_000);
      } else {
        setPhase((p) => (p === "loading" ? "done" : p));
      }
    }
    document.addEventListener("click", onClick);
    window.addEventListener(LOADER_EVENT, onLoader);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener(LOADER_EVENT, onLoader);
    };
  }, []);

  // Página nova chegou: completa a barra e some.
  const [last, setLast] = useState(path + "?" + search);
  const key = path + "?" + search;
  if (key !== last) {
    setLast(key);
    // Se ainda há esqueleto na tela, a página não chegou: a barra segue.
    if (phase === "loading" && activeLoaders === 0) setPhase("done");
  }
  useEffect(() => {
    if (phase !== "done") return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPhase("idle"), 500);
  }, [phase]);

  return (
    <div
      aria-hidden
      className="route-progress"
      style={{
        transform: phase === "idle" ? "scaleX(0)" : phase === "loading" ? "scaleX(0.85)" : "scaleX(1)",
        opacity: phase === "idle" ? 0 : 1,
        transitionDuration: phase === "loading" ? "8s, 0ms" : phase === "done" ? "250ms, 300ms" : "0ms, 300ms",
        // Ao sumir: primeiro apaga, depois zera o tamanho (sem "encolher" na tela).
        transitionDelay: phase === "idle" ? "400ms, 0ms" : "0ms, 0ms",
      }}
    />
  );
}

/** Barra dourada fina no topo enquanto a próxima página carrega. */
export function RouteProgress() {
  return (
    <Suspense fallback={null}>
      <Bar />
    </Suspense>
  );
}
