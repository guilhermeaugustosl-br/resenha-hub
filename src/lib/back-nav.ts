/**
 * Regras do botão "Voltar" (src/components/back-button.tsx), sem React para dar
 * para testar.
 */

/** Telas de topo (menu, início) e de entrada: não precisam de "Voltar". */
const TOP_LEVEL = new Set([
  "/",
  "/lobbies",
  "/agenda",
  "/ranking",
  "/partidas",
  "/temporadas",
  "/conquistas",
  "/mapas",
  "/montar-times",
  "/comunidade",
  "/ajuda",
  "/perfil",
  "/admin",
  "/login",
  "/pedir-acesso",
  "/esqueci-senha",
  "/redefinir-senha",
  "/confirmar-email",
  "/bem-vindo",
  "/novidades",
]);

export function showBack(path: string): boolean {
  const p = normalize(path);
  if (TOP_LEVEL.has(p)) return false;
  if (p.startsWith("/convite/")) return false;
  // Abas do gerenciamento interno (/admin/usuarios etc.) já têm a barra de abas.
  if (/^\/admin\/[^/]+$/.test(p)) return false;
  return true;
}

/**
 * Para onde vai quando não há página anterior do próprio site (link aberto
 * direto do WhatsApp, página recarregada): a "pasta de cima".
 */
export function fallbackFor(path: string): string {
  const p = normalize(path);
  // Perfil de jogador não tem lista própria: a lista de jogadores é o ranking.
  if (p.startsWith("/jogadores/")) return "/ranking";
  const cut = p.lastIndexOf("/");
  const parent = cut <= 0 ? "/" : p.slice(0, cut);
  return parent;
}

function normalize(path: string): string {
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

/**
 * Pilha das páginas visitadas nesta aba, para saber se "voltar" do navegador
 * ainda cai dentro do site. Começa com a página em que a pessoa entrou.
 */
export function nextStack(stack: string[], path: string, isPop: boolean): string[] {
  const top = stack[stack.length - 1];
  if (top === path) return stack;
  if (isPop && stack.length > 1 && stack[stack.length - 2] === path) return stack.slice(0, -1);
  if (isPop) {
    // Voltou para alguma página mais antiga (ou avançou): acha ela na pilha.
    const at = stack.lastIndexOf(path);
    if (at >= 0) return stack.slice(0, at + 1);
  }
  return [...stack, path];
}
