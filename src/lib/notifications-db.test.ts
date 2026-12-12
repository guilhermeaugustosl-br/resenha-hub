import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { checkInAll } from "@/test/checkin";
import { joinLobbyTx, leaveLobbyTx, refreshCheckinTx, type AnyDb } from "./lobby-db";
import { confirmTeamsTx, startBalancingTx } from "./match-db";
import { faltaText, lobbyOpenText, timeAgo } from "./notifications";
import {
  listNotifications,
  markReadTx,
  notifyAllMembersTx,
  purgeOldTx,
  unreadCount,
} from "./notifications-db";
import { registerFaltaTx, revokePenaltyTx } from "./penalties-db";
import { finishMatchTx, saveMapScoreTx } from "./result-db";
import { drawMapsTx } from "./veto-db";

let db: AnyDb;
let client: PGlite;
let ids: string[];
let users: string[];
let lobbyId: string;

const MIN = 60_000;

async function kinds(playerId: string) {
  const n = schema.notifications;
  const rows = await db.select({ k: n.kind }).from(n).where(eq(n.playerId, playerId)).orderBy(asc(n.id));
  return rows.map((r) => r.k);
}

beforeEach(async () => {
  const t = await createTestDb();
  db = t.db as unknown as AnyDb;
  client = t.client;
  ids = [];
  users = [];
  // 12 jogadores com conta de login (quem tem conta recebe aviso).
  for (let i = 0; i < 12; i++) {
    const uid = randomUUID();
    await client.query(`insert into auth.users (id) values ($1)`, [uid]);
    const [p] = await db
      .insert(schema.players)
      .values({ nickname: `j${i}`, userId: uid })
      .returning({ id: schema.players.id });
    ids.push(p.id);
    users.push(uid);
  }
  const [l] = await db.insert(schema.lobbies).values({ createdBy: ids[0] }).returning({ id: schema.lobbies.id });
  lobbyId = l.id;
}, 30_000);

describe("avisos no banco (PGlite com as migrações reais)", () => {
  it("lobby lotado: os 10 confirmados recebem aviso de check-in; a fila não", async () => {
    for (const p of ids.slice(0, 11)) await joinLobbyTx(db, lobbyId, p);
    for (const p of ids.slice(0, 10)) expect(await kinds(p)).toEqual(["checkin_started"]);
    expect(await kinds(ids[10])).toEqual([]);
    const [n] = await listNotifications(db, ids[0]);
    expect(n.href).toBe(`/lobbies/${lobbyId}`);
  });

  it("vaga liberada: quem sobe da fila é avisado e ganha aviso de check-in", async () => {
    for (const p of ids.slice(0, 11)) await joinLobbyTx(db, lobbyId, p);
    await leaveLobbyTx(db, lobbyId, ids[3]);
    expect(await kinds(ids[10])).toEqual(["waitlist_promoted", "checkin_started"]);
  });

  it("no-show: quem perdeu o prazo recebe o aviso da falta; anular também avisa", async () => {
    const t0 = new Date();
    for (const p of ids.slice(0, 11)) await joinLobbyTx(db, lobbyId, p, t0);
    for (const p of ids.slice(1, 10)) {
      await db
        .update(schema.lobbyPlayers)
        .set({ checkedInAt: t0 })
        .where(and(eq(schema.lobbyPlayers.lobbyId, lobbyId), eq(schema.lobbyPlayers.playerId, p)));
    }
    await refreshCheckinTx(db, lobbyId, new Date(t0.getTime() + 6 * MIN));
    expect(await kinds(ids[0])).toEqual(["checkin_started", "penalty"]);
    const [aviso] = await listNotifications(db, ids[0]);
    expect(aviso.title).toBe("Comprometimento −10");
    expect(aviso.body).toContain("agora é 90 (−1,0 no Rating)");
    const [pen] = await db.select().from(schema.penalties).where(eq(schema.penalties.playerId, ids[0]));
    expect(await revokePenaltyTx(db, pen.id, ids[1], null)).toBe(true);
    expect(await kinds(ids[0])).toEqual(["checkin_started", "penalty", "penalty_revoked"]);
  });

  it("abandono registrado pelo organizador tira 20", async () => {
    await registerFaltaTx(db, { playerId: ids[2], reason: "abandon", actorId: ids[0] });
    const [n] = await listNotifications(db, ids[2]);
    expect(n.kind).toBe("penalty");
    expect(n.title).toBe("Comprometimento −20");
    expect(n.body).toContain("Abandonou a partida");
  });

  it("jogador de teste e jogador sem conta não recebem aviso", async () => {
    const [semConta] = await db.insert(schema.players).values({ nickname: "sem" }).returning({ id: schema.players.id });
    const uid = randomUUID();
    await client.query(`insert into auth.users (id) values ($1)`, [uid]);
    const [teste] = await db
      .insert(schema.players)
      .values({ nickname: "bot", userId: uid, isTest: true })
      .returning({ id: schema.players.id });
    const text = lobbyOpenText({ lobbyId, creator: "j0", format: "bo1", scheduledAt: null });
    const sent = await notifyAllMembersTx(db, ids[0], text);
    expect(sent).toBe(11); // os 12 menos quem abriu
    expect(await kinds(ids[0])).toEqual([]);
    expect(await kinds(semConta.id)).toEqual([]);
    expect(await kinds(teste.id)).toEqual([]);
  });

  it("times fechados avisam a todos, capitão com texto próprio; fim de jogo e conquistas", async () => {
    for (const p of ids.slice(0, 10)) await joinLobbyTx(db, lobbyId, p);
    await checkInAll(db, lobbyId);
    await startBalancingTx(db, lobbyId);
    expect((await confirmTeamsTx(db, lobbyId)).ok).toBe(true);
    const [m] = await db.select().from(schema.matches).where(eq(schema.matches.lobbyId, lobbyId));
    const capA = (await listNotifications(db, m.captainA!))[0];
    expect(capA.title).toMatch(/capitão/);
    await drawMapsTx(db, lobbyId);
    await saveMapScoreTx(db, lobbyId, 1, 13, 5);
    expect((await finishMatchTx(db, lobbyId)).ok).toBe(true);

    const rows = await db
      .select({ id: schema.matchPlayers.playerId, team: schema.matchPlayers.team })
      .from(schema.matchPlayers)
      .where(eq(schema.matchPlayers.matchId, m.id));
    const winner = rows.find((r) => r.team === "A")!.id;
    const loser = rows.find((r) => r.team === "B")!.id;
    const w = await listNotifications(db, winner);
    const titles = w.map((x) => x.title);
    expect(titles).toContain("Vitória! Partida encerrada");
    expect(titles.some((t) => t.includes("Estreia"))).toBe(true);
    expect(titles.some((t) => t.includes("Primeira vitória"))).toBe(true);
    const l = (await listNotifications(db, loser)).map((x) => x.title);
    expect(l).toContain("Derrota. Partida encerrada");
    expect(l.some((t) => t.includes("Primeira vitória"))).toBe(false);
  });

  it("marcar como lido mexe só nos avisos do próprio jogador", async () => {
    for (const p of ids.slice(0, 10)) await joinLobbyTx(db, lobbyId, p);
    expect(await unreadCount(db, ids[0])).toBe(1);
    const [other] = await listNotifications(db, ids[1]);
    expect(await markReadTx(db, ids[0], [other.id])).toBe(0); // id de outro jogador
    expect(await unreadCount(db, ids[1])).toBe(1);
    expect(await markReadTx(db, ids[0])).toBe(1);
    expect(await unreadCount(db, ids[0])).toBe(0);
  });

  it("avisos com mais de 30 dias são apagados", async () => {
    await db.insert(schema.notifications).values([
      { playerId: ids[0], kind: "lobby_open", title: "velho", createdAt: new Date(Date.now() - 31 * 86_400_000) },
      { playerId: ids[0], kind: "lobby_open", title: "novo" },
    ]);
    await purgeOldTx(db, ids[0]);
    expect((await listNotifications(db, ids[0])).map((n) => n.title)).toEqual(["novo"]);
  });

  it("link do aviso só aceita caminho interno", async () => {
    await expect(
      db.insert(schema.notifications).values({ playerId: ids[0], kind: "lobby_open", title: "x", href: "//evil.com" }),
    ).rejects.toThrow();
    await expect(
      db.insert(schema.notifications).values({ playerId: ids[0], kind: "lobby_open", title: "x", href: "https://evil.com" }),
    ).rejects.toThrow();
  });
});

describe("RLS dos avisos (como o navegador enxerga)", () => {
  it("logado lê só os próprios avisos; não escreve; anon não lê nada", async () => {
    // auth.uid() de mentira que lê o "sub" do token, como no Supabase.
    await client.exec(`
      create or replace function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    `);
    for (const p of ids.slice(0, 10)) await joinLobbyTx(db, lobbyId, p);
    await client.exec(`set request.jwt.claim.sub = '${users[0]}'; set role authenticated;`);
    const mine = await client.query<{ player_id: string }>(`select player_id from public.notifications`);
    expect(mine.rows.length).toBe(1);
    expect(mine.rows[0].player_id).toBe(ids[0]);
    await expect(client.query(`update public.notifications set read_at = now()`)).rejects.toThrow();
    await expect(
      client.query(`insert into public.notifications (player_id, kind, title) values ($1, 'lobby_open', 'x')`, [ids[0]]),
    ).rejects.toThrow();
    await client.exec(`reset role; set role anon;`);
    await expect(client.query(`select 1 from public.notifications`)).rejects.toThrow();
    await client.exec(`reset role; set request.jwt.claim.sub = '';`);
  });

  it("jogador suspenso/excluído (status != active) não lê nem os próprios", async () => {
    await client.exec(`
      create or replace function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    `);
    await db.insert(schema.notifications).values({ playerId: ids[0], kind: "lobby_open", title: "x" });
    await db.update(schema.players).set({ status: "deleted" }).where(eq(schema.players.id, ids[0]));
    await client.exec(`set request.jwt.claim.sub = '${users[0]}'; set role authenticated;`);
    const r = await client.query(`select 1 from public.notifications`);
    expect(r.rows.length).toBe(0);
    await client.exec(`reset role; set request.jwt.claim.sub = '';`);
  });
});

describe("textos dos avisos", () => {
  it("falta sem desconto no Rating não fala de Rating", () => {
    const t = faltaText({ reason: "no_show", score: 100 });
    expect(t.body).not.toContain("Rating)");
    expect(faltaText({ reason: "abandon", score: 60 }).body).toContain("(−4,0 no Rating)");
  });

  it("tempo relativo", () => {
    const now = new Date("2026-12-11T20:00:00Z");
    expect(timeAgo(new Date(now.getTime() - 10_000), now)).toBe("agora");
    expect(timeAgo(new Date(now.getTime() - 5 * MIN), now)).toBe("há 5 min");
    expect(timeAgo(new Date(now.getTime() - 3 * 60 * MIN), now)).toBe("há 3 h");
    expect(timeAgo(new Date(now.getTime() - 30 * 60 * MIN), now)).toBe("ontem");
    expect(timeAgo(new Date(now.getTime() - 72 * 60 * MIN), now)).toBe("há 3 dias");
  });
});
