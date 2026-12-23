/**
 * Log do servidor CS2 mandado por HTTP (logaddress_add_http): o site lê o
 * chat para os comandos que o MatchZy não tem, como o .complete da GC.
 * Uma linha de chat tem este formato:
 *   L 12/23/2026 - 20:41:37: "Nick<2><[U:1:12345]><CT>" say ".complete"
 * Funções puras; a rota fica em src/app/api/matchzy/log.
 */

const STEAM64_BASE = BigInt("76561197960265728");

export type ChatLine = { steamId64: string; nick: string; text: string; teamOnly: boolean };

const CHAT = /"(.*)<\d+><\[U:1:(\d{1,10})\]><[^>]*>" (say|say_team) "(.*)"\s*$/;

export function parseChat(raw: string): ChatLine[] {
  const out: ChatLine[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const m = CHAT.exec(line);
    if (!m) continue;
    out.push({
      nick: m[1],
      steamId64: (STEAM64_BASE + BigInt(m[2])).toString(),
      teamOnly: m[3] === "say_team",
      text: m[4].trim(),
    });
  }
  return out;
}

/** Comandos de chat que o site entende. */
export type ChatCommand = "complete" | "unpause";

export function chatCommand(text: string): ChatCommand | null {
  const t = text.trim().toLowerCase();
  if (t === ".complete" || t === "!complete" || t === ".completar" || t === "!completar") return "complete";
  if (t === ".unpause" || t === "!unpause" || t === ".up") return "unpause";
  return null;
}

/** Comandos que ligam o envio do log para o site (mandados no Partida liberada). */
export function logCommands(url: string): string[] {
  // Aspas fora da URL: ela é do próprio site (origem + id + token base64url).
  const safe = url.replace(/["';\s]/g, "");
  return ["log on", "logaddress_delall_http", `logaddress_add_http "${safe}"`];
}

/** Texto para o chat do jogo (say pelo RCON), sem aspas nem ";". */
export function sayCommand(text: string): string {
  return `say [Resenha] ${text.replace(/["';\r\n]/g, "")}`;
}
