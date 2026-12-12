/**
 * Link "Enviar ideia ou reportar bug": abre um formulário público do Notion
 * (fora do site) com Nome, Tipo (Ideia, Sugestão, Report de Bug), Descrição e
 * print. O endereço fica na variável de ambiente NEXT_PUBLIC_FEEDBACK_URL, na
 * Vercel. Sem ela (ou com endereço inválido), o botão some.
 */

export type FeedbackLink = {
  href: string;
  /** Texto completo (rodapé e Ajuda). */
  label: string;
  /** Texto curto, para o menu Mais do celular. */
  short: string;
};

/** Só aceita https (nada de javascript:, http: ou link interno). */
export function safeExternalUrl(raw: string | undefined | null): string | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname.includes(".") || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * O link, se estiver configurado. Recebe o valor já lido para que o Next troque
 * process.env.NEXT_PUBLIC_FEEDBACK_URL no build.
 */
export function feedbackLink(raw: string | undefined = process.env.NEXT_PUBLIC_FEEDBACK_URL): FeedbackLink | null {
  const href = safeExternalUrl(raw);
  return href ? { href, label: "Enviar ideia ou reportar bug", short: "Ideia ou bug" } : null;
}
