/**
 * Dados da política de privacidade (/privacidade) que o Gui pode ajustar sem
 * mexer no texto da página.
 */
export const PRIVACY = {
  /** Data da última mudança no texto. Ao mudar a política, atualize aqui. */
  updatedAt: "15/12/2026",
  /**
   * E-mail do encarregado (quem responde pedidos sobre dados). Opcional:
   * cadastre NEXT_PUBLIC_PRIVACY_EMAIL na Vercel. Sem ele, a página manda
   * falar com um admin pelo grupo da comunidade.
   */
  email: process.env.NEXT_PUBLIC_PRIVACY_EMAIL?.trim() || null,
} as const;
