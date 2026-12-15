/**
 * Conferência do GOTV contra "ghosting"/radar externo: com o GOTV ligado e
 * pouco atraso, qualquer um que assista a transmissão vê a posição de todo
 * mundo quase ao vivo e pode passar para um jogador (ou alimentar um radar).
 *
 * O tv_delay NÃO vai na config da partida: o MatchZy avisa que mudar o
 * tv_delay durante a partida estraga a demo. Ele fica no server.cfg; aqui o
 * site só lê o valor pelo RCON e avisa o organizador se estiver baixo.
 */

/** Atraso mínimo aceito (segundos). Faceit/campeonatos usam 90 a 120. */
export const MIN_TV_DELAY = 90;

/**
 * Lê o valor de um cvar na resposta do console. O CS2 responde
 * `tv_delay = 105` (bool vem como `tv_enable = true`) e o formato antigo era
 * `"tv_delay" = "105" ( def. "10" )`.
 */
export function parseCvar(output: string, name: string): number | null {
  const n = name.replace(/[^a-z0-9_]/gi, "");
  const m = new RegExp(
    `(?:^|[^a-z0-9_])"?${n}"?\\s*=\\s*"?(-?[0-9.]+|true|false)`,
    "i",
  ).exec(output);
  if (!m) return null;
  const raw = m[1].toLowerCase();
  if (raw === "true") return 1;
  if (raw === "false") return 0;
  const v = Number(raw);
  return Number.isFinite(v) ? v : null;
}

/** Aviso para o organizador, ou null se está tudo certo (ou não deu para ler). */
export function gotvWarning(
  tvEnable: number | null,
  tvDelay: number | null,
): string | null {
  if (tvEnable === null || tvEnable === 0) return null;
  if (tvDelay === null) return null;
  if (tvDelay >= MIN_TV_DELAY) return null;
  return `Atenção: o GOTV do servidor está com só ${tvDelay} s de atraso. Quem assistir pela transmissão vê a posição de todo mundo quase ao vivo. Peça ao dono do servidor para pôr tv_delay ${MIN_TV_DELAY + 15} no server.cfg (vale a partir da próxima partida).`;
}

/** Lê tv_enable e tv_delay pelo RCON. Nunca joga erro: devolve o aviso ou null. */
export async function checkGotv(
  exec: (command: string) => Promise<string>,
): Promise<string | null> {
  try {
    const enable = parseCvar(await exec("tv_enable"), "tv_enable");
    const delay = parseCvar(await exec("tv_delay"), "tv_delay");
    return gotvWarning(enable, delay);
  } catch {
    return null;
  }
}
