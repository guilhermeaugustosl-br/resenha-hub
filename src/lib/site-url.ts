/** Endereço oficial do site em produção. */
export const OFFICIAL_SITE_URL = "https://resenha-hub.vercel.app";

/**
 * Endereço fixo do site, quando dá para saber sem olhar a requisição:
 * 1. NEXT_PUBLIC_SITE_URL, se estiver cadastrada;
 * 2. o endereço oficial, quando é o deploy de produção da Vercel.
 * Fora disso (previews, dev, testes) devolve null e quem chama usa o Host.
 */
export function fixedSiteUrl(env: Record<string, string | undefined> = process.env): string | null {
  const configured = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (env.VERCEL_ENV === "production") return OFFICIAL_SITE_URL;
  return null;
}
