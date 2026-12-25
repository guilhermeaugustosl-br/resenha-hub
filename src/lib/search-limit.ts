/**
 * Freio da busca: no máximo LIMIT consultas por jogador a cada WINDOW_MS. Fica na
 * memória de cada instância do servidor, sem tabela nova: segura quem dispara
 * pedido em série, e a digitação normal (com a espera do campo) não chega perto.
 */
export const LIMIT = 40;
export const WINDOW_MS = 30_000;

const recent = new Map<string, number[]>();

export function allowSearch(playerId: string, now = Date.now()): boolean {
  const since = now - WINDOW_MS;
  if (recent.size > 200) for (const [id, times] of recent) if (times.at(-1)! <= since) recent.delete(id);
  const times = (recent.get(playerId) ?? []).filter((t) => t > since);
  if (times.length >= LIMIT) return false;
  recent.set(playerId, [...times, now]);
  return true;
}
