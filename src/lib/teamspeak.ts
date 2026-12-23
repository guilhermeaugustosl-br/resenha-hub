/**
 * Conversa com o TeamSpeak 3 da comunidade pelo WebQuery (HTTPS).
 * O acesso vem todo em TEAMSPEAK_KEY, gerado por teamspeak/instalar-ts.sh:
 *   ts1|host|porta|chave da API|certificado (DER em base64)
 * O certificado é do próprio servidor e é o ÚNICO aceito, então ninguém no
 * caminho consegue se passar por ele. O usuário da chave só pode listar,
 * cutucar, mandar mensagem e mover. Nada disto vai para o navegador.
 */
import { request } from "node:https";

export type TsConfig = { host: string; port: number; apiKey: string; cert: string };

export function parseTsKey(raw: string | undefined): TsConfig | null {
  const [version, host, port, apiKey, der, ...rest] = (raw ?? "").trim().split("|");
  if (version !== "ts1" || rest.length || !host || !apiKey || !der) return null;
  if (!/^[\w.-]+$/.test(host) || !/^\d{1,5}$/.test(port) || !/^[A-Za-z0-9+/=]+$/.test(der)) return null;
  const lines = der.match(/.{1,64}/g)!.join("\n");
  return {
    host,
    port: Number(port),
    apiKey,
    cert: `-----BEGIN CERTIFICATE-----\n${lines}\n-----END CERTIFICATE-----\n`,
  };
}

export const tsConfig = () => parseTsKey(process.env.TEAMSPEAK_KEY);

/** Abre o TeamSpeak da pessoa já no nosso servidor, com o nick do site. */
export const tsJoinUrl = (cfg: TsConfig, nickname: string) =>
  `ts3server://${cfg.host}?nickname=${encodeURIComponent(nickname)}`;

export class TsError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

type Row = Record<string, string>;
export type TsCall = (command: string, params?: Record<string, unknown>) => Promise<Row[]>;

const TIMEOUT_MS = 5_000;

export const tsCaller =
  (cfg: TsConfig): TsCall =>
  (command, params = {}) =>
    new Promise((resolve, reject) => {
      const down = (why: string) => reject(new TsError(-1, `TeamSpeak não respondeu (${why})`));
      const req = request(
        {
          host: cfg.host,
          port: cfg.port,
          path: `/1/${command}`,
          method: "POST",
          ca: cfg.cert,
          // O certificado não tem o IP: quem garante a identidade é o `ca` acima.
          checkServerIdentity: () => undefined,
          agent: false,
          headers: { "x-api-key": cfg.apiKey, "content-type": "application/json" },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
        (res) => {
          let raw = "";
          res.setEncoding("utf8");
          res.on("data", (c) => (raw += c));
          res.on("error", (e) => down(e.message));
          res.on("end", () => {
            try {
              const j = JSON.parse(raw) as { body?: Row[]; status: { code: number; message: string } };
              // 1281 = lista vazia: não é erro.
              if (j.status.code === 0 || j.status.code === 1281) resolve(j.body ?? []);
              else reject(new TsError(j.status.code, `TeamSpeak recusou ${command}: ${j.status.message}`));
            } catch {
              down("resposta inválida");
            }
          });
        },
      );
      req.on("error", (e) => down(e.name === "TimeoutError" || e.name === "AbortError" ? "tempo esgotado" : e.message));
      req.end(JSON.stringify(params));
    });

export type TsClient = { clid: number; cid: number; uid: string; nickname: string };

/** Quem está online (sem os usuários de query, como o próprio site). */
export async function onlineClients(ts: TsCall): Promise<TsClient[]> {
  return (await ts("clientlist", { "-uid": "" }))
    .filter((c) => c.client_type === "0" && c.client_unique_identifier)
    .map((c) => ({
      clid: Number(c.clid),
      cid: Number(c.cid),
      uid: c.client_unique_identifier,
      nickname: c.client_nickname ?? "",
    }));
}

export type TsChannels = { general: number; A: number; B: number };

/**
 * Canais pelo nome: "Time A…" e "Time B…" (dá para enfeitar o nome, ex.:
 * "[ Time A ]"). O canal geral é o padrão do servidor, onde todo mundo cai.
 */
export function pickChannels(rows: Row[]): TsChannels | null {
  const named = (t: "a" | "b") =>
    rows.find((r) => new RegExp(`(^|[^\\p{L}\\p{N}])time ${t}($|[^\\p{L}\\p{N}])`, "iu").test(r.channel_name ?? ""));
  const general = rows.find((r) => r.channel_flag_default === "1");
  const a = named("a");
  const b = named("b");
  return general && a && b ? { general: Number(general.cid), A: Number(a.cid), B: Number(b.cid) } : null;
}

export async function teamChannels(ts: TsCall): Promise<TsChannels> {
  const c = pickChannels(await ts("channellist", { "-flags": "" }));
  if (!c) throw new TsError(-2, 'Não achei os canais "Time A" e "Time B" no TeamSpeak');
  return c;
}

/** Move vários de uma vez. Quem saiu ou já está no canal não atrapalha os outros. */
export async function moveClients(ts: TsCall, clids: number[], cid: number): Promise<void> {
  if (clids.length) await ts("clientmove", { clid: clids, cid, "-continueonerror": "" });
}

/** Manda o código de ligação: cutucada (abre janela) e mensagem (fica no chat). */
export async function sendCode(ts: TsCall, clids: number[], code: string): Promise<void> {
  await ts("clientupdate", { client_nickname: "RESENHA HUB" }).catch(() => {}); // só o nome de quem manda
  for (const clid of clids) {
    await ts("clientpoke", { clid, msg: `Seu código no site é ${code}. Não foi você? Ignore.` });
    await ts("sendtextmessage", {
      targetmode: 1,
      target: clid,
      msg: `Código para ligar seu TS no RESENHA HUB: ${code} (vale 10 minutos). Se não foi você que pediu, ignore.`,
    }).catch(() => {});
  }
}
