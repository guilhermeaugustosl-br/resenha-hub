/**
 * Links para o jogador "Reportar bug" e "Dar sugestão". Os dois abrem páginas
 * do Notion (fora do site), cadastradas como variáveis de ambiente na Vercel:
 *   NEXT_PUBLIC_BUG_URL       página/formulário para reportar bug (com print)
 *   NEXT_PUBLIC_FEEDBACK_URL  página de ideias, sugestões e opiniões
 * Sem a variável (ou com endereço inválido), o botão correspondente some.
 */

export type FeedbackKey = "bug" | "ideia";

export type FeedbackLink = {
  key: FeedbackKey;
  href: string;
  label: string;
  hint: string;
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
 * Os links que estão configurados, na ordem em que aparecem.
 * Recebe os valores já lidos para que o Next troque process.env.NEXT_PUBLIC_*
 * no build (não dá para ler essas variáveis por nome dinâmico).
 */
export function feedbackLinks(
  env: { bug?: string; ideia?: string } = {
    bug: process.env.NEXT_PUBLIC_BUG_URL,
    ideia: process.env.NEXT_PUBLIC_FEEDBACK_URL,
  },
): FeedbackLink[] {
  const out: FeedbackLink[] = [];
  const bug = safeExternalUrl(env.bug);
  if (bug) out.push({ key: "bug", href: bug, label: "Reportar bug", hint: "Algo quebrou? Conte o que aconteceu e mande o print." });
  const ideia = safeExternalUrl(env.ideia);
  if (ideia) out.push({ key: "ideia", href: ideia, label: "Dar sugestão", hint: "Ideias, sugestões e opiniões sobre o site e o mix." });
  return out;
}
