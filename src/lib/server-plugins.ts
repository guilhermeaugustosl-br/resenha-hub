/**
 * Plugins do CounterStrikeSharp que atrapalham uma partida do MatchZy. Funções
 * puras: o site lê o `css_plugins list` e monta os comandos de descarregar.
 *
 * Por quê: o servidor (FireGames) tem o GameModeManager, que liga o modo retake
 * carregando o "Retakes Plugin" (B3none). O MatchZy não desliga plugins ao
 * montar a partida, e o retake continua mexendo nos times. Foi o que aconteceu
 * na partida 27 (17/12): o pessoal aquecia no retake e teve que escolher lado.
 */

export type CssPlugin = { id: number; name: string; loaded: boolean };

/** Linhas como `[#14:LOADED]: "Retakes Plugin" (2.1.5) by B3none`. */
export function parsePluginsList(out: string): CssPlugin[] {
  const list: CssPlugin[] = [];
  for (const m of out.matchAll(/\[#(\d+):([A-Z_]+)\]:\s*"([^"\r\n]+)"/g)) {
    list.push({ id: Number(m[1]), name: m[3], loaded: m[2] === "LOADED" });
  }
  return list;
}

/** Modos de jogo que não podem rodar junto com uma partida (retake e o defuse instantâneo dele). */
const BLOCKING = /retake|instadefuse/i;

/** Comandos para descarregar o que estiver carregado e atrapalhar. Pelo número do plugin. */
export function unloadBlockingCommands(list: CssPlugin[]): { commands: string[]; names: string[] } {
  const hit = list.filter((p) => p.loaded && BLOCKING.test(p.name));
  return {
    commands: hit.map((p) => `css_plugins unload ${p.id}`),
    names: hit.map((p) => p.name),
  };
}

/**
 * Modo competitivo do GameModeManager (FireGames). Nome no GameModeManager.json
 * do servidor (21/12): "Competitivo", config comp.cfg. O comando aceita o nome
 * ou o arquivo sem ".cfg"; "comp" evita problema com acento.
 */
export const COMPETITIVE_MODE = { arg: "comp", config: "comp.cfg" };

/**
 * Se o GameModeManager estiver carregado: põe o modo dele em competitivo SEM
 * trocar o mapa (css_gamemode só muda o estado; só funciona pelo console/RCON)
 * e aplica o comp.cfg, como o organizador fazia na mão no menu de modos. Quem
 * troca o mapa depois é o próprio MatchZy, ao montar a partida.
 */
export function competitiveModeCommands(list: CssPlugin[]): string[] {
  const gmm = list.some((p) => p.loaded && /gamemodemanager/i.test(p.name.replace(/\s/g, "")));
  return gmm ? [`css_gamemode ${COMPETITIVE_MODE.arg}`, `exec ${COMPETITIVE_MODE.config}`] : [];
}
