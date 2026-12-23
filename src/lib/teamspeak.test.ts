import { createServer } from "node:https";
import type { AddressInfo } from "node:net";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import type { AnyDb } from "./lobby-db";
import { parseTsKey, pickChannels, tsCaller, TsError, type TsCall } from "./teamspeak";
import {
  CODE_TTL_MS,
  confirmTsCode,
  gatherAll,
  linkCandidates,
  placeTeams,
  requestTsCode,
  RESEND_MS,
  tsLinkOf,
  unlinkTs,
} from "./teamspeak-db";

/** TeamSpeak de mentira com as respostas do servidor real 3.13.9. */
function fakeTs(who: { uid: string; cid?: number }[]) {
  const clients = who.map((w, i) => ({ clid: i + 10, cid: w.cid ?? 1, uid: w.uid }));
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
          client_nickname: `ts-${c.uid}`,
        })),
      ];
    if (cmd === "channellist")
      return [
        { cid: "1", channel_name: "Resenha", channel_flag_default: "1" },
        { cid: "2", channel_name: "Time A", channel_flag_default: "0" },
        { cid: "3", channel_name: "Time B", channel_flag_default: "0" },
      ];
    if (cmd === "clientmove")
      for (const c of clients) if ((p.clid as number[]).includes(c.clid)) c.cid = p.cid as number;
    if (cmd === "clientpoke") sent.push({ to: p.clid as number, msg: p.msg as string });
    return [];
  };
  const at = (uid: string) => clients.find((c) => c.uid === uid)?.cid;
  return { ts, clients, calls, sent, at };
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
    f.clients.push({ clid: 50, cid: 1, uid: "u3" });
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

describe("ligar meu TS", () => {
  const me = () => ids[4];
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
    expect(pickChannels(base)).toEqual({ general: 1, A: 4, B: 5 });
    expect(pickChannels([row("1", "Geral", "1"), row("6", "Time Azul"), row("5", "Time B")])).toBeNull();
  });

  it("chave inválida desliga a integração", () => {
    for (const k of [undefined, "", "ts1|h|1|k", "ts2|h|1|k|QUJD", "ts1|h/x|1|k|QUJD", "ts1|h|1|k|QUJD|x"]) expect(parseTsKey(k)).toBeNull();
    expect(parseTsKey(" ts1|1.2.3.4|10443|k|QUJD\n")).toMatchObject({ host: "1.2.3.4", port: 10443, apiKey: "k" });
  });

  it("só aceita o servidor com o certificado da chave", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ts-"));
    const cert = (n: string) => {
      const [k, c] = [join(dir, `${n}.key`), join(dir, `${n}.crt`)];
      execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-keyout", k, "-out", c, "-days", "2", "-subj", "/CN=resenha-ts"], { stdio: "ignore" });
      return { key: readFileSync(k), cert: readFileSync(c, "utf8") };
    };
    const [real, fake] = [cert("real"), cert("fake")];
    let hits = 0;
    const srv = createServer({ key: real.key, cert: real.cert }, (req, res) => {
      hits++;
      res.end(JSON.stringify({ body: [{ clid: "1" }], status: { code: 0, message: req.headers["x-api-key"] } }));
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    const base = { host: "127.0.0.1", port: (srv.address() as AddressInfo).port, apiKey: "k" };
    expect(await tsCaller({ ...base, cert: real.cert })("whoami")).toEqual([{ clid: "1" }]);
    await expect(tsCaller({ ...base, cert: fake.cert })("whoami")).rejects.toThrow(TsError);
    expect(hits).toBe(1); // com o certificado errado a chave nem sai
    srv.close();
  });
});
