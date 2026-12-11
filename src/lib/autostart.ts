/**
 * "Partida liberada": depois de carregar a partida no MatchZy, espera o mapa
 * certo subir no servidor, dá um aquecimento curto avisando no chat e força o
 * início (o MatchZy começa pelo round faca quando o lado é "knife").
 *
 * Roda depois da resposta (next/server `after`), então não pode jogar erro:
 * devolve um resumo para o log.
 */

export type Exec = (command: string) => Promise<string>;

export type AutoStartOptions = {
  /** Mapa que tem que estar carregado (ex.: de_mirage). */
  map: string;
  warmupSeconds?: number;
  /** Quanto tempo esperar o mapa trocar antes de desistir. */
  mapTimeoutMs?: number;
  pollMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Confere antes do start se a partida ainda deve começar (ex.: lobby ainda em jogo). */
  stillWanted?: () => Promise<boolean>;
};

const defaultSleep = (ms: number) =>
  new Promise<void>((r) => setTimeout(r, ms));

/** O `status` do CS2 lista o mapa carregado, ex.: "[1: de_mirage | main lump | mapload]". */
export function statusHasMap(status: string, map: string): boolean {
  const m = map.toLowerCase().replace(/[^a-z0-9_]/g, "");
  if (!m) return false;
  return new RegExp(`(^|[^a-z0-9_])${m}([^a-z0-9_]|$)`, "i").test(status);
}

export async function autoStartMatch(
  exec: Exec,
  opts: AutoStartOptions,
): Promise<string> {
  const sleep = opts.sleep ?? defaultSleep;
  const warmup = Math.max(0, Math.round(opts.warmupSeconds ?? 30));
  const timeout = opts.mapTimeoutMs ?? 90_000;
  const poll = opts.pollMs ?? 3_000;

  // O changelevel do MatchZy é imediato, mas o servidor leva uns segundos
  // para subir o mapa; durante a troca o RCON pode nem responder.
  await sleep(poll);
  let ready = false;
  for (let waited = poll; waited <= timeout; waited += poll) {
    try {
      if (statusHasMap(await exec("status"), opts.map)) {
        ready = true;
        break;
      }
    } catch {
      // servidor trocando de mapa: tenta de novo
    }
    await sleep(poll);
  }
  if (!ready)
    return `mapa ${opts.map} não apareceu no servidor; início automático cancelado`;

  // Uns segundos para o MatchZy aplicar o aquecimento do mapa novo.
  await sleep(5_000);
  const say = (msg: string) => exec(`say ${msg}`).catch(() => "");
  await say(`Partida liberada! Round faca em ${warmup} segundos.`);
  if (warmup > 10) {
    await sleep((warmup - 10) * 1000);
    await say("Round faca em 10 segundos.");
    await sleep(10_000);
  } else {
    await sleep(warmup * 1000);
  }

  if (opts.stillWanted && !(await opts.stillWanted()))
    return "partida mudou durante o aquecimento; início cancelado";
  try {
    await exec("css_start");
    return "partida iniciada (round faca)";
  } catch (e) {
    return `falha ao iniciar: ${(e as Error).message}`;
  }
}
