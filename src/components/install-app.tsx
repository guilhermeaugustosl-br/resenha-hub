"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { detectPlatform, dismissedRecently, installPath, type InstallPath } from "@/lib/install-app";

/**
 * Botão "Instalar app": vira app no celular (ícone na tela inicial, abre sem a
 * barra do navegador) e programa no PC (janela própria, atalho no menu Iniciar).
 *
 * Chrome/Edge/Samsung avisam com o evento beforeinstallprompt, que o script do
 * layout guarda em window.__resenhaInstall antes do React carregar. Com ele, um
 * toque abre a janela de instalar do próprio navegador. No iPhone a Apple não
 * deixa: mostramos o passo a passo do Compartilhar.
 */

type PromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

declare global {
  interface Window {
    __resenhaInstall?: PromptEvent | null;
  }
}

const DISMISS_KEY = "resenha-instalar-agora-nao";

/** Script que roda antes do React: guarda o aviso de instalação para não perder. */
export const INSTALL_CAPTURE_SCRIPT = `window.__resenhaInstall=null;addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__resenhaInstall=e;dispatchEvent(new Event("resenha-install"))});addEventListener("appinstalled",function(){window.__resenhaInstall=null;dispatchEvent(new Event("resenha-install"))});`;

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

type Snapshot = "server" | "installed" | InstallPath;

function subscribe(cb: () => void) {
  window.addEventListener("resenha-install", cb);
  const mq = window.matchMedia("(display-mode: standalone)");
  mq.addEventListener("change", cb);
  return () => {
    window.removeEventListener("resenha-install", cb);
    mq.removeEventListener("change", cb);
  };
}

function snapshot(): Snapshot {
  if (isStandalone()) return "installed";
  return installPath({
    ua: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    canPrompt: !!window.__resenhaInstall,
  });
}

function useInstall() {
  const state = useSyncExternalStore(subscribe, snapshot, () => "server" as const);

  // Service worker sem cache: alguns navegadores (Samsung, Edge antigo) só
  // oferecem instalar com ele registrado. É o mesmo dos avisos do sininho.
  useEffect(() => {
    if (state !== "server" && state !== "installed" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
  }, [state]);

  return state;
}

async function runPrompt(): Promise<boolean> {
  const e = window.__resenhaInstall;
  if (!e) return false;
  await e.prompt();
  const { outcome } = await e.userChoice;
  // O mesmo aviso não pode ser usado duas vezes.
  window.__resenhaInstall = null;
  window.dispatchEvent(new Event("resenha-install"));
  return outcome === "accepted";
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-label="Compartilhar" className="inline size-5 align-text-bottom text-sky-400" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  );
}

function DownloadIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </svg>
  );
}

/** Passo a passo para quando o navegador não instala sozinho. */
function Guide({ path }: { path: InstallPath }) {
  const platform = typeof navigator === "undefined" ? "desktop" : detectPlatform(navigator.userAgent, navigator.maxTouchPoints);

  if (path === "in-app") {
    return (
      <ol className="list-decimal space-y-2 pl-5 text-zinc-300">
        <li>Você abriu o site dentro de outro app (Instagram, Facebook...). Ele não deixa instalar.</li>
        <li>
          Toque nos <strong>três pontinhos</strong> e escolha <strong>Abrir no navegador</strong> (Chrome ou Safari).
        </li>
        <li>Lá, toque de novo em <strong>Instalar app</strong>.</li>
      </ol>
    );
  }

  if (path === "ios") {
    return (
      <ol className="list-decimal space-y-2 pl-5 text-zinc-300">
        <li>
          Abra o site no <strong>Safari</strong>. Se veio pelo WhatsApp, toque em <strong>Abrir no Safari</strong> (ou no
          ícone da bússola) primeiro.
        </li>
        <li>
          Toque em <ShareIcon /> <strong>Compartilhar</strong>, na barra de baixo (no iPad fica em cima).
        </li>
        <li>
          Role e toque em <strong>Adicionar à Tela de Início</strong>, depois em <strong>Adicionar</strong>.
        </li>
        <li>Pronto: o ícone da Resenha aparece junto com seus apps e abre em tela cheia.</li>
      </ol>
    );
  }

  if (platform === "android") {
    return (
      <ol className="list-decimal space-y-2 pl-5 text-zinc-300">
        <li>
          Abra o site no <strong>Chrome</strong> (se veio pelo WhatsApp, toque nos três pontinhos e em{" "}
          <strong>Abrir no Chrome</strong>).
        </li>
        <li>
          Toque nos <strong>três pontinhos</strong> no canto de cima.
        </li>
        <li>
          Toque em <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.
        </li>
      </ol>
    );
  }

  return (
    <ol className="list-decimal space-y-2 pl-5 text-zinc-300">
      <li>
        Abra o site no <strong>Google Chrome</strong> ou no <strong>Microsoft Edge</strong> (o Firefox não instala site).
      </li>
      <li>
        Clique no ícone de instalar <DownloadIcon className="inline size-4 align-text-bottom" /> no canto direito da barra de
        endereço, ou no menu <strong>⋮</strong> &gt; <strong>Transmitir, salvar e compartilhar</strong> &gt;{" "}
        <strong>Instalar página como app</strong>.
      </li>
      <li>A Resenha abre numa janela própria e ganha atalho na área de trabalho e no menu Iniciar.</li>
    </ol>
  );
}

function GuideDialog({ path, onClose }: { path: InstallPath; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Portal no body: a animação de troca de página usa transform, que prenderia
  // o "fixed" dentro do conteúdo em vez da tela.
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="instalar-titulo">
      <button type="button" aria-label="Fechar" onClick={onClose} className="absolute inset-0 bg-black/70 backdrop-blur-[2px]" />
      <div className="relative w-full max-w-md rounded-t-2xl border border-zinc-800 bg-zinc-950 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-left shadow-2xl sm:rounded-2xl">
        <h2 id="instalar-titulo" className="mb-1 text-xl font-bold uppercase text-cream">
          Instalar a Resenha
        </h2>
        <p className="mb-4 text-sm text-zinc-400">Leva 10 segundos e fica com cara de app: ícone próprio e tela cheia.</p>
        <Guide path={path} />
        <button
          type="button"
          onClick={onClose}
          className="btn mt-5 min-h-11 w-full rounded-lg bg-amber-500 font-display font-bold uppercase tracking-wider text-zinc-950 hover:bg-amber-400"
        >
          Entendi
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** Abre a instalação do navegador ou, sem ela, o passo a passo. */
function useInstallAction(state: Snapshot) {
  const [guide, setGuide] = useState<InstallPath | null>(null);
  const install = async () => {
    if (state === "prompt") {
      await runPrompt().catch(() => false);
      return;
    }
    if (state !== "server" && state !== "installed") setGuide(state);
  };
  const dialog = guide ? <GuideDialog path={guide} onClose={() => setGuide(null)} /> : null;
  return { install, dialog };
}

/**
 * Botão simples. `desktopOnlyWhenReady`: no topo do PC só aparece quando o
 * navegador já pode instalar com um clique, para não poluir o menu.
 */
export function InstallAppButton({
  className,
  desktopOnlyWhenReady = false,
}: {
  className?: string;
  desktopOnlyWhenReady?: boolean;
}) {
  const state = useInstall();
  const { install, dialog } = useInstallAction(state);
  if (state === "server" || state === "installed") return null;
  if (desktopOnlyWhenReady && state !== "prompt") return null;

  return (
    <>
      <button type="button" onClick={install} className={className}>
        <DownloadIcon />
        Instalar app
      </button>
      {dialog}
    </>
  );
}

/** Cartão na página inicial. "Agora não" esconde por 30 dias. */
export function InstallAppBanner() {
  const state = useInstall();
  const { install, dialog } = useInstallAction(state);
  // Lido só no navegador; no servidor começa escondido para não piscar.
  const hidden = useSyncExternalStore(
    subscribe,
    () => dismissedRecently(localStorage.getItem(DISMISS_KEY)),
    () => true,
  );

  if (state === "server" || state === "installed" || hidden) return dialog;

  const platform = detectPlatform(navigator.userAgent, navigator.maxTouchPoints);
  const texto =
    platform === "desktop"
      ? "Abra a Resenha numa janela própria, com atalho na área de trabalho, sem procurar aba."
      : "Coloque a Resenha na tela inicial do celular e abra como um app, em tela cheia.";

  return (
    <>
      <section
        aria-label="Instalar o app"
        className="flex w-full items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-left sm:p-4"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon-192.png" alt="" width={44} height={44} className="size-11 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg leading-tight font-bold uppercase text-cream">Instale o app da Resenha</p>
          <p className="text-sm text-zinc-400">{texto}</p>
        </div>
        <div className="flex shrink-0 flex-col items-stretch gap-1 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={install}
            className="btn flex min-h-10 items-center justify-center gap-1.5 rounded-md bg-amber-500 px-3 font-display font-bold uppercase tracking-wider text-zinc-950 hover:bg-amber-400"
          >
            <DownloadIcon />
            Instalar
          </button>
          <button
            type="button"
            onClick={() => {
              localStorage.setItem(DISMISS_KEY, String(Date.now()));
              window.dispatchEvent(new Event("resenha-install"));
            }}
            className="min-h-9 px-2 text-xs text-zinc-500 hover:text-zinc-200"
          >
            Agora não
          </button>
        </div>
      </section>
      {dialog}
    </>
  );
}
