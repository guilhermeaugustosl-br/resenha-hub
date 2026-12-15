/**
 * Instalar o site como app (PWA): descobre qual caminho mostrar para cada
 * aparelho. Sem dependência de navegador para dar para testar.
 *
 * - "prompt": o navegador avisou que dá para instalar (Chrome, Edge, Samsung,
 *   Opera no Android e no PC). Um toque no botão abre a janela de instalar.
 * - "ios": iPhone/iPad. A Apple não deixa site instalar sozinho, então
 *   mostramos o passo a passo do Compartilhar > Adicionar à Tela de Início.
 * - "in-app": aberto dentro do Instagram/Facebook/TikTok etc., que não instalam.
 * - "manual": outros navegadores (Firefox, Safari do Mac...). Passo a passo.
 */
export type InstallPath = "prompt" | "ios" | "in-app" | "manual";

export type Platform = "ios" | "android" | "desktop";

export function detectPlatform(ua: string, maxTouchPoints = 0): Platform {
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  // iPad com iPadOS 13+ se apresenta como Mac, mas tem tela de toque.
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

/** Navegadores embutidos em apps que não conseguem instalar site. */
export function isInAppBrowser(ua: string): boolean {
  return /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Line\/|Snapchat|Twitter/i.test(ua);
}

/** Firefox, Safari do Mac etc. sabem instalar só pelo menu deles. */
export function installPath(opts: { ua: string; maxTouchPoints?: number; canPrompt: boolean }): InstallPath {
  if (opts.canPrompt) return "prompt";
  if (isInAppBrowser(opts.ua)) return "in-app";
  if (detectPlatform(opts.ua, opts.maxTouchPoints) === "ios") return "ios";
  return "manual";
}

/** Por quanto tempo o aviso da página inicial some depois do "Agora não". */
export const DISMISS_DAYS = 30;

export function dismissedRecently(savedAt: string | null, now = Date.now()): boolean {
  if (!savedAt) return false;
  const t = Number(savedAt);
  if (!Number.isFinite(t)) return false;
  return now - t < DISMISS_DAYS * 24 * 60 * 60 * 1000;
}
