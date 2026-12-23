/**
 * Conversa com o TeamSpeak 3 da comunidade pelo ServerQuery (texto puro, TCP).
 * O acesso fica em `teamspeak_server`, cadastrado em /admin/servidores: um
 * usuário criado pelo próprio site que só lista, cutuca, manda mensagem, move e
 * muda nome de canal.
 * A conexão não é criptografada (o TS3 da hospedagem só oferece essa), por
 * isso a senha de administrador é usada uma vez e nunca guardada.
 */
import { connect } from "node:net";

export type TsServer = { host: string; voicePort: number };
export type TsConfig = TsServer & { queryPort: number; login: string; password: string; sid: number };

/** Abre o TeamSpeak da pessoa já no nosso servidor, com o nick do site. */
export const tsJoinUrl = (s: TsServer, nickname: string) =>
  `ts3server://${s.host}?port=${s.voicePort}&nickname=${encodeURIComponent(nickname)}`;

/** Códigos do próprio TS, mais estes do site. */
export const TS_DOWN = -1;
export const TS_NO_CHANNELS = -2;
export const TS_NOT_TS3 = -3;
const TS_EMPTY = 1281;
const TS_FLOOD = 524;

export class TsError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

type Row = Record<string, string>;
type Param = string | number | string[] | number[];
export type TsCall = (command: string, params?: Record<string, Param>) => Promise<Row[]>;

const ESCAPES: [string, string][] = [
  ["\\", "\\\\"],
  ["/", "\\/"],
  [" ", "\\s"],
  ["|", "\\p"],
  ["\x07", "\\a"],
  ["\b", "\\b"],
  ["\f", "\\f"],
  ["\n", "\\n"],
  ["\r", "\\r"],
  ["\t", "\\t"],
  ["\v", "\\v"],
];
const toTs = new Map(ESCAPES);
const fromTs = new Map(ESCAPES.map(([a, b]) => [b, a]));
/** Nenhum valor consegue virar outro comando: espaço, barra e quebra de linha saem escapados. */
export const tsEscape = (v: string) => v.replace(/[\\/ |\x07\b\f\n\r\t\v]/g, (c) => toTs.get(c)!);
const tsUnescape = (v: string) => v.replace(/\\./g, (c) => fromTs.get(c) ?? c);

/** `{ cid: 2, clid: [5, 6], "-uid": "" }` vira `cid=2 clid=5|clid=6 -uid`. */
export function tsCommand(command: string, params: Record<string, Param> = {}): string {
  const pair = (k: string, v: string | number) => `${k}=${tsEscape(String(v))}`;
  const entries = Object.entries(params);
  const one = entries.filter(([k, v]) => !k.startsWith("-") && !Array.isArray(v)) as [string, string | number][];
  const many = entries.filter(([, v]) => Array.isArray(v)) as [string, (string | number)[]][];
  const rows = (many[0]?.[1] ?? []).map((_, i) => many.map(([k, v]) => pair(k, v[i])).join(" "));
  return [command, ...one.map(([k, v]) => pair(k, v)), rows.join("|"), ...entries.map(([k]) => k).filter((k) => k.startsWith("-"))]
    .filter(Boolean)
    .join(" ");
}

export const parseRows = (line: string): Row[] =>
  line.split("|").map((row) =>
    Object.fromEntries(
      row
        .split(" ")
        .filter(Boolean)
        .map((kv) => {
          const i = kv.indexOf("=");
          return i < 0 ? [kv, ""] : [kv.slice(0, i), tsUnescape(kv.slice(i + 1))];
        }),
    ),
  );

const TIMEOUT_MS = 5_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Uma conexão crua. Um comando por vez, na ordem. */
async function openSession(host: string, port: number): Promise<{ ts: TsCall; close: () => void }> {
  const down = (why: string) => new TsError(TS_DOWN, `TeamSpeak não respondeu (${why})`);
  const socket = connect({ host, port });
  socket.setEncoding("utf8");
  socket.setNoDelay(true);

  let buffer = "";
  let broken: TsError | null = null;
  const lines: string[] = [];
  let wake: (() => void) | null = null;
  const stop = (e: TsError) => {
    broken ??= e;
    wake?.();
  };
  socket.on("data", (chunk) => {
    buffer += chunk;
    const parts = buffer.split(/[\r\n]+/);
    buffer = parts.pop()!;
    lines.push(...parts.filter(Boolean));
    // O SSH (TeamSpeak 6) se apresenta e fica esperando.
    if (lines[0]?.startsWith("SSH-")) stop(new TsError(TS_NOT_TS3, "A porta respondeu em SSH, não em TeamSpeak 3"));
    wake?.();
  });
  socket.on("error", (e: NodeJS.ErrnoException) => stop(down(e.code ?? e.message)));
  socket.on("close", () => stop(down("conexão fechada")));

  const nextLine = async (deadline: number): Promise<string> => {
    for (;;) {
      if (broken?.code === TS_NOT_TS3) throw broken;
      if (lines.length) return lines.shift()!;
      if (broken) throw broken;
      const left = deadline - Date.now();
      if (left <= 0) throw down("tempo esgotado");
      await new Promise<void>((r) => {
        const t = setTimeout(r, left);
        wake = () => {
          clearTimeout(t);
          r();
        };
      });
    }
  };

  const run = async (command: string, params?: Record<string, Param>): Promise<Row[]> => {
    if (broken) throw broken;
    socket.write(`${tsCommand(command, params)}\n`);
    const deadline = Date.now() + TIMEOUT_MS;
    let body = "";
    for (;;) {
      const line = await nextLine(deadline);
      if (!line.startsWith("error ")) {
        if (!line.startsWith("notify")) body = line;
        continue;
      }
      const [status] = parseRows(line.slice(6));
      const code = Number(status.id);
      if (code === 0) return body ? parseRows(body) : [];
      if (code === TS_EMPTY) return [];
      throw new TsError(code, `TeamSpeak recusou ${command}: ${status.msg}`);
    }
  };

  // Se a resposta atrasar, a sessão não serve mais: a próxima leitura viria trocada.
  let queue: Promise<unknown> = Promise.resolve();
  const ts: TsCall = (command, params) => {
    const job = queue.then(async () => {
      try {
        return await run(command, params);
      } catch (e) {
        if (e instanceof TsError && e.code === TS_FLOOD) {
          await sleep(3_200);
          return run(command, params);
        }
        if (e instanceof TsError && e.code < 0) stop(e);
        throw e;
      }
    });
    queue = job.catch(() => {});
    return job;
  };
  const close = () => {
    if (!broken) socket.end("quit\n");
    else socket.destroy();
    const t = setTimeout(() => socket.destroy(), 1_000);
    t.unref();
  };

  try {
    const hello = await nextLine(Date.now() + TIMEOUT_MS);
    if (hello !== "TS3") throw new TsError(TS_NOT_TS3, "A porta não respondeu como TeamSpeak 3");
    await nextLine(Date.now() + TIMEOUT_MS); // "Welcome to the TeamSpeak 3 ServerQuery interface…"
  } catch (e) {
    socket.destroy();
    throw e;
  }
  return { ts, close };
}

/**
 * Abre a conexão só no primeiro comando (muita vez não há ninguém para mover)
 * e fecha no fim, dando certo ou não.
 */
export async function withTs<T>(cfg: TsConfig, run: (ts: TsCall) => Promise<T>): Promise<T> {
  let session: ReturnType<typeof openSession> | null = null;
  const open = async () => {
    const s = await openSession(cfg.host, cfg.queryPort);
    try {
      await s.ts("login", { client_login_name: cfg.login, client_login_password: cfg.password });
      await s.ts("use", { sid: cfg.sid });
    } catch (e) {
      s.close();
      throw e;
    }
    return s;
  };
  try {
    return await run(async (command, params) => (await (session ??= open())).ts(command, params));
  } finally {
    await (session as ReturnType<typeof openSession> | null)?.then((s) => s.close()).catch(() => {});
  }
}

// ---------- Ligar o servidor ao site (uma vez) ----------

const SITE_LOGIN = "resenhahub";
const SITE_GROUP = "RESENHA HUB";
/** O mínimo para ver quem está online, cutucar, mandar mensagem, mover e renomear canal. */
const SITE_PERMS: Record<string, number> = {
  b_virtualserver_select: 1,
  b_virtualserver_client_list: 1,
  b_virtualserver_channel_list: 1,
  b_channel_join_permanent: 1,
  b_channel_join_semi_permanent: 1,
  b_channel_join_temporary: 1,
  b_channel_join_ignore_password: 1,
  b_channel_join_ignore_maxclients: 1,
  i_client_move_power: 100,
  i_client_poke_power: 100,
  i_client_private_textmessage_power: 100,
  i_channel_join_power: 100,
  b_channel_modify_name: 1,
  i_channel_modify_power: 100,
};

export type TsAdmin = TsServer & { queryPort: number; login: string; password: string };

/**
 * Entra como administrador, cria os canais que faltarem e um usuário restrito
 * para o site. Pode rodar de novo: reaproveita canais e grupo e troca o usuário.
 */
export async function setupTs(admin: TsAdmin, pace = 350): Promise<{ config: TsConfig; created: string[] }> {
  const { ts: raw, close } = await openSession(admin.host, admin.queryPort);
  // De fábrica o TS bane quem manda mais de 10 comandos em 3 s.
  const ts: TsCall = async (command, params) => {
    await sleep(pace);
    return raw(command, params);
  };
  const created: string[] = [];
  try {
    await ts("login", { client_login_name: admin.login, client_login_password: admin.password });
    // Folga para o site, que conecta de endereços que mudam. Sem permissão, segue no limite normal.
    await ts("instanceedit", {
      serverinstance_serverquery_flood_commands: 60,
      serverinstance_serverquery_flood_time: 3,
    }).catch(ignoreRefusal);

    const servers = await ts("serverlist");
    const server =
      servers.find((s) => Number(s.virtualserver_port) === admin.voicePort) ?? (servers.length === 1 ? servers[0] : null);
    if (!server) throw new TsError(TS_DOWN, `Não há servidor de voz na porta ${admin.voicePort}`);
    const sid = Number(server.virtualserver_id);
    await ts("use", { sid });

    let channels = await ts("channellist", LIST);
    let above = channels.find((c) => c.channel_flag_default === "1")?.cid ?? "0";
    for (const team of ["a", "b"] as const) {
      let channel = channelOf(channels, team);
      if (!channel) {
        const name = `Time ${team.toUpperCase()}`;
        await ts("channelcreate", { channel_name: name, channel_flag_permanent: 1, channel_order: above });
        created.push(name);
        channels = await ts("channellist", LIST);
        channel = channelOf(channels, team);
      }
      if (channel && channel.channel_topic !== TOPIC[team])
        await ts("channeledit", { cid: channel.cid, channel_topic: TOPIC[team] });
      above = channel?.cid ?? above;
    }

    // Grupo de query (type=2) só com o necessário.
    const groupId = async () =>
      (await ts("servergrouplist")).find((g) => g.name === SITE_GROUP && g.type === "2")?.sgid;
    let sgid = await groupId();
    if (!sgid) {
      await ts("servergroupadd", { name: SITE_GROUP, type: 2 });
      sgid = await groupId();
    }
    if (!sgid) throw new TsError(TS_DOWN, "O grupo do site não foi criado");
    const perms = Object.entries(SITE_PERMS);
    await ts("servergroupaddperm", {
      sgid,
      permsid: perms.map(([k]) => k),
      permvalue: perms.map(([, v]) => v),
      permnegated: perms.map(() => 0),
      permskip: perms.map(() => 1),
    });

    // O usuário é da instância, por isso fora de qualquer servidor virtual.
    await ts("use", { sid: 0 });
    for (const old of await ts("queryloginlist"))
      if (old.client_login_name === SITE_LOGIN) await ts("querylogindel", { cldbid: old.cldbid });
    const [login] = await ts("queryloginadd", { client_login_name: SITE_LOGIN });
    if (!login?.client_login_password) throw new TsError(TS_DOWN, "O usuário do site não foi criado");
    await ts("use", { sid });
    await ts("servergroupaddclient", { sgid, cldbid: login.cldbid });

    const config: TsConfig = {
      host: admin.host,
      // A digitada: a hospedagem pode mostrar por fora uma porta diferente da de dentro.
      voicePort: admin.voicePort,
      queryPort: admin.queryPort,
      sid,
      login: login.client_login_name ?? SITE_LOGIN,
      password: login.client_login_password,
    };
    // Prova final com o usuário que vai ficar guardado.
    await withTs(config, async (site) => {
      await teamChannels(site);
      await onlineClients(site);
    });
    return { config, created };
  } finally {
    close();
  }
}

function ignoreRefusal(e: unknown): Row[] {
  if (e instanceof TsError && e.code > 0) return [];
  throw e;
}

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

export type TsChannels = {
  general: number;
  A: number;
  B: number;
  /** Nomes de agora. Nulo num canal sem a marca do site: renomear faria perdê-lo de vista. */
  names: { A: string; B: string } | null;
};

const LIST = { "-topic": "", "-flags": "" };
/** Marca no tópico: o nome muda a cada partida, o canal continua o mesmo. */
const TOPIC = { a: "Canal do Time A (RESENHA HUB)", b: "Canal do Time B (RESENHA HUB)" };

/** Canal pela marca do site; sem ela, pelo nome "Time A…" ou "Time B…" (vale enfeitar: "[ Time A ]"). */
const channelOf = (rows: Row[], team: "a" | "b") =>
  rows.find((r) => r.channel_topic === TOPIC[team]) ??
  rows.find(
    (r) =>
      !Object.values(TOPIC).includes(r.channel_topic) &&
      new RegExp(`(^|[^\\p{L}\\p{N}])time ${team}($|[^\\p{L}\\p{N}])`, "iu").test(r.channel_name ?? ""),
  );

/** O canal geral é o padrão do servidor, onde todo mundo cai. */
export function pickChannels(rows: Row[]): TsChannels | null {
  const general = rows.find((r) => r.channel_flag_default === "1");
  const a = channelOf(rows, "a");
  const b = channelOf(rows, "b");
  if (!general || !a || !b) return null;
  const marked = a.channel_topic === TOPIC.a && b.channel_topic === TOPIC.b;
  return {
    general: Number(general.cid),
    A: Number(a.cid),
    B: Number(b.cid),
    names: marked ? { A: a.channel_name, B: b.channel_name } : null,
  };
}

export async function teamChannels(ts: TsCall): Promise<TsChannels> {
  const c = pickChannels(await ts("channellist", LIST));
  if (!c) throw new TsError(TS_NO_CHANNELS, 'Não achei os canais "Time A" e "Time B" no TeamSpeak');
  return c;
}

/** Limite do TS para nome de canal. */
const CHANNEL_NAME_MAX = 40;

/**
 * "Time <capitão>" nos canais; sem capitães, volta a "Time A" e "Time B".
 * É enfeite: se o TS recusar (nome já usado, por exemplo), fica como estava.
 */
export async function nameChannels(
  ts: TsCall,
  ch: TsChannels,
  captains: { A?: string | null; B?: string | null } = {},
): Promise<void> {
  if (!ch.names) return;
  const now = { ...ch.names };
  const want = (t: "A" | "B") => [...`Time ${captains[t]?.trim() || t}`].slice(0, CHANNEL_NAME_MAX).join("");
  const rename = async (t: "A" | "B", name: string) => {
    if (now[t] === name) return;
    try {
      await ts("channeledit", { cid: ch[t], channel_name: name });
      now[t] = name;
    } catch (e) {
      if (!(e instanceof TsError) || e.code < 0) throw e;
      console.warn(`[teamspeak] nome do canal ${t}: ${e.message}`);
    }
  };
  // Dois canais não podem ter o mesmo nome: se os capitães trocaram de lado, solta um antes.
  if (now.B.toLowerCase() === want("A").toLowerCase()) await rename("B", "Time B (trocando)");
  await rename("A", want("A"));
  await rename("B", want("B"));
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
