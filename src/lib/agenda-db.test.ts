import { and, eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { slotStart } from "./agenda";
import { agendaDay, slotVoterIds, toggleVoteTx } from "./agenda-db";
import type { AnyDb } from "./lobby-db";

// 14/12/2026 10:00 em Brasília.
const now = new Date("2026-12-14T13:00:00Z");
const slot = { day: "2026-12-14", hour: 20 };

let db: AnyDb;
let ids: string[];
let org: string;

async function addPlayer(nickname: string, role: "member" | "organizer" = "member") {
  const userId = crypto.randomUUID();
  await db.execute(sql`insert into auth.users (id) values (${userId})`);
  const [p] = await db
    .insert(schema.players)
    .values({ nickname, role, userId })
    .returning({ id: schema.players.id });
  return p.id;
}

beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
  org = await addPlayer("org", "organizer");
  ids = [];
  for (let i = 0; i < 11; i++) ids.push(await addPlayer(`j${i}`));
}, 30_000);

const orgNotices = () =>
  db
    .select()
    .from(schema.notifications)
    .where(and(eq(schema.notifications.playerId, org), eq(schema.notifications.kind, "agenda_full")));

describe("agenda no banco", () => {
  it("marca e desmarca", async () => {
    const r1 = await toggleVoteTx(db, ids[0], slot, now);
    expect(r1).toMatchObject({ ok: true, voted: true, count: 1 });
    const day = await agendaDay(db, slot.day, ids[0], now);
    const h20 = day.find((h) => h.hour === 20)!;
    expect(h20).toMatchObject({ count: 1, iVoted: true, open: true, lobby: null });
    expect(h20.voters[0].nickname).toBe("j0");
    const r2 = await toggleVoteTx(db, ids[0], slot, now);
    expect(r2).toMatchObject({ ok: true, voted: false, count: 0 });
  });

  it("não deixa marcar horário que já começou", async () => {
    const r = await toggleVoteTx(db, ids[0], slot, new Date("2026-12-14T23:05:00Z"));
    expect(r.ok).toBe(false);
  });

  it("avisa organizadores uma vez só quando bate 10", async () => {
    for (let i = 0; i < 9; i++) await toggleVoteTx(db, ids[i], slot, now);
    expect(await orgNotices()).toHaveLength(0);
    const r = await toggleVoteTx(db, ids[9], slot, now);
    expect(r).toMatchObject({ ok: true, count: 10, reached: true });
    expect(await orgNotices()).toHaveLength(1);
    // 11º não repete o aviso; sair e voltar ao 10 também não (só no cruzamento para cima).
    await toggleVoteTx(db, ids[10], slot, now);
    expect(await orgNotices()).toHaveLength(1);
    expect(await slotVoterIds(db, slot)).toHaveLength(11);
  });

  it("mostra o lobby marcado para o horário e não avisa se já existe", async () => {
    const [l] = await db
      .insert(schema.lobbies)
      .values({ createdBy: org, scheduledAt: slotStart(slot) })
      .returning({ id: schema.lobbies.id });
    for (let i = 0; i < 10; i++) await toggleVoteTx(db, ids[i], slot, now);
    expect(await orgNotices()).toHaveLength(0);
    const h20 = (await agendaDay(db, slot.day, ids[0], now)).find((h) => h.hour === 20)!;
    expect(h20.lobby).toMatchObject({ id: l.id, status: "open", players: 0 });
    // Votar não põe ninguém no lobby.
    const inLobby = await db.select().from(schema.lobbyPlayers).where(eq(schema.lobbyPlayers.lobbyId, l.id));
    expect(inLobby).toHaveLength(0);
  });
});

describe("resumo da agenda (início)", () => {
  it("conta por horário e diz se eu marquei", async () => {
    const { agendaSummary } = await import("./agenda-db");
    await toggleVoteTx(db, ids[0], slot, now);
    await toggleVoteTx(db, ids[1], slot, now);
    await toggleVoteTx(db, ids[1], { day: slot.day, hour: 21 }, now);
    const s = await agendaSummary(db, slot.day, ids[0], now);
    expect(s.find((h) => h.hour === 20)).toMatchObject({ count: 2, iVoted: true, open: true });
    expect(s.find((h) => h.hour === 21)).toMatchObject({ count: 1, iVoted: false });
    expect(s.find((h) => h.hour === 15)).toMatchObject({ count: 0, iVoted: false });
  });
});
