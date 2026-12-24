import { createServer, type AddressInfo, type Server } from "node:net";
import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import type { AnyDb } from "./lobby-db";
import {
  parseRows,
  pickChannels,
  TS_DOWN,
  TS_NOT_TS3,
  tsCommand,
  TsError,
  withTs,
  type TsCall,
  type TsConfig,
} from "./teamspeak";
import {
  CODE_TTL_MS,
  confirmTsCode,
  gatherAll,
  isOnTs,
  linkByNickname,
  linkCandidates,
  linkNickname,
  placeTeams,
  requestTsCode,
  RESEND_MS,
  saveTsServer,
  tsConfig,
  tsLinkOf,
  tsServer,
  unlinkTs,
} from "./teamspeak-db";

/** TeamSpeak de mentira com as respostas do servidor real 3.13.9. */
function fakeTs(who: { uid: string; cid?: number; nick?: string }[]) {
  const clients = who.map((w, i) => ({ clid: i + 10, cid: w.cid ?? 1, uid: w.uid, nick: w.nick }));
  const names: Record<number, string> = { 2: "Time A", 3: "Time B" };
  const calls: string[] = [];
  const sent: { to: number; msg: string }[] = [];
  const ts: TsCall = async (cmd, p = {}) => {
    calls.push(cmd);
    if (cmd === "clientlist")
      return [
        { clid: "1", cid: "1", client_type: "1", client_unique_identifier: "query", client_nickname: "RESENHA HUB" },
        ...clients.map((c) => ({
          clid: String(c.clid),
          cid: String(c.cid),
          client_type: "0",
          client_unique_identifier: c.uid,
          client_nickname: c.nick ?? `ts-${c.uid}`,
        })),
      ];
    if (cmd === "channellist")
      return [
        { cid: "1", channel_name: "Resenha", channel_topic: "", channel_flag_default: "1" },
        { cid: "2", channel_name: names[2], channel_topic: "Canal do Time A (RESENHA HUB)", channel_flag_default: "0" },
        { cid: "3", channel_name: names[3], channel_topic: "Canal do Time B (RESENHA HUB)", channel_flag_default: "0" },
      ];
    if (cmd === "channeledit") {
      const name = p.channel_name as string;
      if (Object.values(names).some((n) => n.toLowerCase() === name.toLowerCase())) throw new TsError(771, "channel name is already in use");
      names[p.cid as number] = name;
    }
    if (cmd === "clientmove")
      for (const c of clients) if ((p.clid as number[]).includes(c.clid)) c.cid = p.cid as number;
    if (cmd === "clientpoke") sent.push({ to: p.clid as number, msg: p.msg as string });
    return [];
  };
  const at = (uid: string) => clients.find((c) => c.uid === uid)?.cid;
  return { ts, clients, calls, sent, at, names };
}

let db: AnyDb;
let ids: string[];
let lobbyId: string;
const NOW = new Date("2026-12-23T20:00:00Z");
const later = (ms: number) => new Date(NOW.getTime() + ms);
const setStatus = (status: "veto" | "live" | "finished" | "cancelled", id = lobbyId) =>
  db.update(schema.lobbies).set({ status }).where(eq(schema.lobbies.id, id));

async function newMatch(players: string[]) {
  const [l] = await db.insert(schema.lobbies).values({ createdBy: players[0], status: "veto", format: "bo1" }).returning();
  const [m] = await db.insert(schema.matches).values({ lobbyId: l.id, format: "bo1" }).returning();
  await db.insert(schema.matchPlayers).values(
    players.map((playerId, i) => ({ matchId: m.id, playerId, team: i % 2 ? ("B" as const) : ("A" as const), muBefore: 25, sigmaBefore: 8 })),
  );
  return l.id;
}

// 6 jogadores: p0, p2, p4 no time A; p1, p3, p5 no B. p5 é de teste.
beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  ids = [];
  for (let i = 0; i < 6; i++) {
    const userId = crypto.randomUUID();
    await db.execute(sql`insert into auth.users (id) values (${userId})`);
    const [p] = await db.insert(schema.players).values({ nickname: `jogador${i}`, userId, isTest: i === 5 }).returning();
    ids.push(p.id);
  }
  lobbyId = await newMatch(ids);
  // p0 a p3 com TS ligado; p4 não.
  await db.insert(schema.teamspeakLinks).values(ids.slice(0, 4).map((playerId, i) => ({ playerId, uid: `u${i}`, linkedAt: NOW })));
}, 30_000);

describe("separar os times", () => {
  it("leva cada um para o canal do time e diz quem faltou", async () => {
    const f = fakeTs([{ uid: "u0" }, { uid: "u1" }, { uid: "u2" }, { uid: "visita" }]);
    const s = await placeTeams(db, f.ts, lobbyId);
    expect([f.at("u0"), f.at("u1"), f.at("u2"), f.at("visita")]).toEqual([2, 3, 2, 1]);
    expect(new Set(s!.placed)).toEqual(new Set([ids[0], ids[1], ids[2]]));
    expect(s).toMatchObject({ offline: [ids[3]], unlinked: [ids[4]] });
  });

  it("quem entra atrasado é levado; quem saiu do canal porque quis fica em paz", async () => {
    const f = fakeTs([{ uid: "u0" }, { uid: "u1" }, { uid: "u2" }]);
    await placeTeams(db, f.ts, lobbyId);
    f.clients[0].cid = 1;
    f.clients.push({ clid: 50, cid: 1, uid: "u3", nick: undefined });
    await placeTeams(db, f.ts, lobbyId, { mode: "new" });
    expect(f.at("u3")).toBe(3);
    expect(f.at("u0")).toBe(1);
    // Todos os ligados já foram levados: nem fala com o TS.
    f.calls.length = 0;
    await placeTeams(db, f.ts, lobbyId, { mode: "new" });
    expect(f.calls).toEqual([]);
  });

  it("o botão do jogador só mexe nele", async () => {
    const f = fakeTs([{ uid: "u0" }, { uid: "u1" }]);
    await placeTeams(db, f.ts, lobbyId, { mode: "all", only: ids[1] });
    expect([f.at("u0"), f.at("u1")]).toEqual([1, 3]);
  });

  it("move as duas conexões de quem está no PC e no celular", async () => {
    const f = fakeTs([{ uid: "u0" }, { uid: "u0" }]);
    await placeTeams(db, f.ts, lobbyId);
    expect(f.clients.map((c) => c.cid)).toEqual([2, 2]);
  });

  it("TS fora do ar: guarda o erro e não quebra", async () => {
    const s = await placeTeams(db, async () => { throw new TsError(-1, "TeamSpeak não respondeu (x)"); }, lobbyId);
    expect(s).toMatchObject({ error: "TeamSpeak não respondeu (x)", placed: [] });
  });

  it("não mexe depois que a partida acabou", async () => {
    await setStatus("finished");
    const f = fakeTs([{ uid: "u0" }]);
    expect(await placeTeams(db, f.ts, lobbyId)).toBeNull();
    expect(f.calls).toEqual([]);
  });
});

describe("juntar no fim", () => {
  it("só depois de acabar, e só quem está nos canais dos times", async () => {
    const f = fakeTs([{ uid: "u0", cid: 2 }, { uid: "u1", cid: 3 }, { uid: "u2", cid: 9 }, { uid: "visita", cid: 2 }]);
    await setStatus("live");
    expect(await gatherAll(db, f.ts, lobbyId)).toBe(0);
    await setStatus("cancelled");
    expect(await gatherAll(db, f.ts, lobbyId)).toBe(2);
    expect([f.at("u0"), f.at("u1"), f.at("u2"), f.at("visita")]).toEqual([1, 1, 9, 2]);
  });

  it("não tira do canal quem já está na próxima partida", async () => {
    await newMatch([ids[0], ids[4]]);
    await setStatus("finished");
    const f = fakeTs([{ uid: "u0", cid: 2 }, { uid: "u1", cid: 3 }]);
    await gatherAll(db, f.ts, lobbyId);
    expect([f.at("u0"), f.at("u1")]).toEqual([2, 1]);
  });
});

describe("nome dos canais", () => {
  const captains = (a: string, b: string, id = lobbyId) =>
    db.update(schema.matches).set({ captainA: a, captainB: b }).where(eq(schema.matches.lobbyId, id));

  it("leva o nome do capitão e volta ao normal no fim", async () => {
    await captains(ids[2], ids[5]); // o capitão B é de teste: vale o nome mesmo assim
    const f = fakeTs([{ uid: "u0" }]);
    await placeTeams(db, f.ts, lobbyId);
    expect(f.names).toEqual({ 2: "Time jogador2", 3: "Time jogador5" });
    f.calls.length = 0;
    await placeTeams(db, f.ts, lobbyId);
    expect(f.calls).not.toContain("channeledit"); // já está certo
    await setStatus("finished");
    await gatherAll(db, f.ts, lobbyId);
    expect(f.names).toEqual({ 2: "Time A", 3: "Time B" });
  });

  it("capitães que trocaram de lado não travam no nome repetido", async () => {
    const f = fakeTs([{ uid: "u0" }]);
    await captains(ids[0], ids[1]);
    await placeTeams(db, f.ts, lobbyId);
    await captains(ids[1], ids[0]);
    await placeTeams(db, f.ts, lobbyId);
    expect(f.names).toEqual({ 2: "Time jogador1", 3: "Time jogador0" });
  });

  it("o fim de uma partida não apaga o nome da próxima", async () => {
    const f = fakeTs([{ uid: "u0" }]);
    const next = await newMatch([ids[0], ids[1]]);
    await captains(ids[0], ids[1], next);
    await placeTeams(db, f.ts, next);
    await setStatus("finished");
    await gatherAll(db, f.ts, lobbyId);
    expect(f.names).toEqual({ 2: "Time jogador0", 3: "Time jogador1" });
  });

  it("nome recusado pelo TS não atrapalha a separação; sem a marca do site não renomeia", async () => {
    await captains(ids[0], ids[1]);
    const f = fakeTs([{ uid: "u0" }]);
    const refuse: TsCall = async (c, p) => {
      if (c === "channeledit") throw new TsError(2568, "insufficient client permissions");
      return f.ts(c, p);
    };
    expect(await placeTeams(db, refuse, lobbyId)).toMatchObject({ placed: [ids[0]] });
    expect((await placeTeams(db, refuse, lobbyId))!.error).toBeUndefined();
    const unmarked: TsCall = async (c, p) => (await f.ts(c, p)).map((r) => ({ ...r, channel_topic: "" }));
    f.calls.length = 0;
    await placeTeams(db, unmarked, lobbyId);
    expect(f.calls).not.toContain("channeledit");
  });
});

describe("ligar meu TS", () => {
  const me = () => ids[4];
  it("entrou pelo botão: o código no nome liga sozinho, e só o próprio jogador", async () => {
    const player = { id: me(), nickname: "Slayde" };
    const nick = linkNickname(player.id, player.nickname, NOW);
    expect(nick).toMatch(/^Slayde [2-9A-Z]{5}$/);
    expect(linkNickname(me(), "x".repeat(24), NOW)).toHaveLength(30); // limite do TS
    const f = fakeTs([{ uid: "outro", nick: "Slayde" }]);
    expect(await linkByNickname(db, f.ts, player, NOW)).toEqual({ ok: false, waiting: true });
    f.clients.push({ clid: 50, cid: 1, uid: "novo", nick });
    // O código de um não serve para a conta de outro.
    expect(await linkByNickname(db, f.ts, { id: ids[5], nickname: "Slayde" }, NOW)).toEqual({ ok: false, waiting: true });
    // Página aberta há duas horas: venceu.
    expect(await linkByNickname(db, f.ts, player, later(2 * 3_600_000))).toEqual({ ok: false, waiting: true });
    expect(await linkByNickname(db, f.ts, player, later(3_600_000))).toEqual({ ok: true });
    expect(await tsLinkOf(db, me())).toEqual({ nickname: "Slayde" });
  });

  it("conectado só enquanto está no servidor de voz", async () => {
    const f = fakeTs([{ uid: "u0" }]);
    expect(await isOnTs(db, f.ts, ids[0])).toBe(true);
    expect(await isOnTs(db, f.ts, ids[1])).toBe(false); // ligado, mas fora
    expect(await isOnTs(db, f.ts, me())).toBe(false); // sem TS ligado
  });

  it("botão num TS que já é de outro jogador não rouba a ligação", async () => {
    const f = fakeTs([{ uid: "u0", nick: linkNickname(me(), "Slayde", NOW) }]);
    expect(await linkByNickname(db, f.ts, { id: me(), nickname: "Slayde" }, NOW)).toMatchObject({ ok: false, error: expect.stringMatching(/outro jogador/) });
    expect(await tsLinkOf(db, me())).toBeNull();
  });

  it("lista só quem ainda não tem dono, manda o código e liga", async () => {
    const f = fakeTs([{ uid: "u0" }, { uid: "novo" }]);
    expect(await linkCandidates(db, f.ts, me())).toEqual([{ uid: "novo", nickname: "ts-novo" }]);
    expect(await requestTsCode(db, f.ts, me(), "novo", NOW, "012345")).toEqual({ ok: true });
    expect(f.sent).toHaveLength(1);
    expect(f.sent[0].msg).toContain("012345");
    expect(f.sent[0].msg.length).toBeLessThanOrEqual(100); // limite do TS para cutucada
    expect(await tsLinkOf(db, me())).toBeNull();
    expect(await confirmTsCode(db, f.ts, me(), "012345", later(1000))).toEqual({ ok: true });
    expect(await tsLinkOf(db, me())).toEqual({ nickname: "ts-novo" });
    // Código usado não vale de novo.
    expect((await confirmTsCode(db, f.ts, me(), "012345", later(2000))).ok).toBe(false);
    await unlinkTs(db, me());
    expect(await tsLinkOf(db, me())).toBeNull();
  });

  it("código errado 5 vezes trava, mesmo com o certo depois", async () => {
    const f = fakeTs([{ uid: "novo" }]);
    await requestTsCode(db, f.ts, me(), "novo", NOW, "111111");
    for (let i = 0; i < 5; i++) expect((await confirmTsCode(db, f.ts, me(), "222222", NOW)).ok).toBe(false);
    expect((await confirmTsCode(db, f.ts, me(), "111111", NOW)).ok).toBe(false);
  });

  it("código vencido, de outro jogador ou para TS já ligado não serve", async () => {
    const f = fakeTs([{ uid: "novo" }, { uid: "u0" }]);
    await requestTsCode(db, f.ts, me(), "novo", NOW, "111111");
    expect((await confirmTsCode(db, f.ts, ids[5], "111111", NOW)).ok).toBe(false);
    expect((await confirmTsCode(db, f.ts, me(), "111111", later(CODE_TTL_MS + 1))).ok).toBe(false);
    expect(await requestTsCode(db, f.ts, me(), "u0", later(RESEND_MS + 1))).toMatchObject({ ok: false });
    expect(f.sent).toHaveLength(1);
  });

  it("ninguém enche a mesma pessoa de códigos, nem com outra conta", async () => {
    const f = fakeTs([{ uid: "novo" }]);
    await requestTsCode(db, f.ts, me(), "novo", NOW);
    expect((await requestTsCode(db, f.ts, me(), "novo", later(1000))).ok).toBe(false);
    expect((await requestTsCode(db, f.ts, ids[5], "novo", later(1000))).ok).toBe(false);
    expect((await requestTsCode(db, f.ts, ids[5], "novo", later(RESEND_MS + 1))).ok).toBe(true);
    expect(f.sent).toHaveLength(2);
  });

  it("trocar de TS mantém o antigo até o código novo ser confirmado", async () => {
    const f = fakeTs([{ uid: "novo" }]);
    await requestTsCode(db, f.ts, ids[0], "novo", NOW, "111111");
    const [row] = await db.select().from(schema.teamspeakLinks).where(and(eq(schema.teamspeakLinks.playerId, ids[0]), eq(schema.teamspeakLinks.uid, "u0")));
    expect(row.pendingUid).toBe("novo");
  });
});

describe("conexão", () => {
  it("canais pelo nome, mesmo enfeitados; faltando um, avisa", () => {
    const row = (cid: string, channel_name: string, def = "0") => ({ cid, channel_name, channel_flag_default: def });
    const base = [row("1", "Geral", "1"), row("4", "🔥 [ TIME A ] 🔥"), row("5", "Time B - Resenha"), row("6", "Time Azul")];
    expect(pickChannels(base)).toEqual({ general: 1, A: 4, B: 5, names: null });
    expect(pickChannels([row("1", "Geral", "1"), row("6", "Time Azul"), row("5", "Time B")])).toBeNull();
  });

  it("nenhum valor vira outro comando, e a resposta volta igual", () => {
    const evil = "a b|c/d\\e\nquit\r\tf";
    const line = tsCommand("clientpoke", { clid: 5, msg: evil });
    expect(line).toBe("clientpoke clid=5 msg=a\\sb\\pc\\/d\\\\e\\nquit\\r\\tf");
    expect(parseRows(line.slice("clientpoke ".length))).toEqual([{ clid: "5", msg: evil }]);
    expect(tsCommand("clientmove", { clid: [1, 2], cid: 3, "-continueonerror": "" })).toBe(
      "clientmove cid=3 clid=1|clid=2 -continueonerror",
    );
  });

  it("guarda a senha do site criptografada e devolve igual", async () => {
    vi.stubEnv("SECRETS_KEY", "x".repeat(40));
    expect(await tsConfig(db)).toBeNull();
    await saveTsServer(db, CFG);
    await saveTsServer(db, { ...CFG, host: "outro" }); // trocar de servidor: continua uma linha só
    const rows = await db.select().from(schema.teamspeakServer);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(CFG.password);
    expect(await tsConfig(db)).toEqual({ ...CFG, host: "outro" });
    expect(await tsServer(db)).toEqual({ host: "outro", voicePort: 9987 });
    vi.stubEnv("SECRETS_KEY", "y".repeat(40));
    expect(await tsConfig(db)).toBeNull();
    vi.unstubAllEnvs();
  });
});

const CFG: TsConfig = { host: "127.0.0.1", voicePort: 9987, queryPort: 0, login: "resenhahub", password: "s/e n|h+a", sid: 1 };

/** Porta de query de mentira: responde cada linha com o que `answer` devolver. */
async function queryServer(answer: (line: string, n: number) => string, hello = "TS3\n\rWelcome to the TeamSpeak 3 ServerQuery interface\n\r") {
  const got: string[] = [];
  let connections = 0;
  const srv: Server = createServer((c) => {
    connections++;
    c.on("error", () => {});
    c.write(hello);
    let buf = "";
    c.on("data", (d) => {
      const parts = (buf += d).split("\n");
      buf = parts.pop()!;
      for (const line of parts) {
        if (line === "quit") return c.end();
        got.push(line);
        const out = answer(line, got.length);
        // Quebra no meio, como acontece na rede de verdade.
        c.write(out.slice(0, 5));
        setTimeout(() => c.write(out.slice(5)), 2);
      }
    });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  open.push(srv);
  return { cfg: { ...CFG, queryPort: (srv.address() as AddressInfo).port }, got, connections: () => connections };
}
const open: Server[] = [];
afterEach(() => open.splice(0).forEach((s) => s.close()));
const OK = "error id=0 msg=ok\n\r";

describe("porta de query", () => {
  it("entra, escolhe o servidor de voz e lê as listas", async () => {
    const q = await queryServer((l) =>
      l.startsWith("clientlist") ? `clid=1 client_nickname=Z\\sé|clid=2 client_nickname=b\n\r${OK}` : l === "vazio" ? "error id=1281 msg=database\\sempty\\sresult\\sset\n\r" : OK,
    );
    const [people, none] = await withTs(q.cfg, async (ts) => [await ts("clientlist", { "-uid": "" }), await ts("vazio")]);
    expect(people).toEqual([{ clid: "1", client_nickname: "Z é" }, { clid: "2", client_nickname: "b" }]);
    expect(none).toEqual([]);
    expect(q.got).toEqual(["login client_login_name=resenhahub client_login_password=s\\/e\\sn\\ph+a", "use sid=1", "clientlist -uid", "vazio"]);
    expect(q.connections()).toBe(1);
  });

  it("sem comando nenhum, nem conecta", async () => {
    const q = await queryServer(() => OK);
    expect(await withTs(q.cfg, async () => 7)).toBe(7);
    expect(q.connections()).toBe(0);
  });

  it("senha recusada, porta fechada e TeamSpeak 6 (SSH) dão erros diferentes", async () => {
    const who = (cfg: TsConfig) => withTs(cfg, (ts) => ts("whoami")).then(() => null, (e: TsError) => e.code);
    const q = await queryServer(() => "error id=520 msg=invalid\\sloginname\\sor\\spassword\n\r");
    expect(await who(q.cfg)).toBe(520);
    expect(q.got).toHaveLength(1); // não insiste: insistir dá bloqueio
    const ssh = await queryServer(() => "", "SSH-2.0-TS3\r\n");
    expect(await who(ssh.cfg)).toBe(TS_NOT_TS3);
    expect(ssh.got).toEqual([]); // a senha nem sai
    expect(await who({ ...CFG, queryPort: 1 })).toBe(TS_DOWN);
  });

  it("aviso de excesso de comandos: espera e repete", async () => {
    let refused = false;
    const q = await queryServer((l) => (l === "whoami" && !refused ? ((refused = true), "error id=524 msg=client\\sis\\sflooding extra_msg=please\\swait\\s3\\sseconds\n\r") : OK));
    await withTs(q.cfg, (ts) => ts("whoami"));
    expect(q.got.filter((l) => l === "whoami")).toHaveLength(2);
  }, 10_000);
});
