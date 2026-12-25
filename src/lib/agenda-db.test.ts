import { and, eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import { addDays, agendaHours, slotStart } from "./agenda";
import { agendaDay, agendaSummary, agendaWeek, copyTodayTx, saveVotesTx, setVotesTx, slotVoterIds } from "./agenda-db";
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

/** Marca se não estava marcado, desmarca se estava, pelo mesmo caminho do cartão. */
async function toggle(database: AnyDb, playerId: string, { day, hour }: { day: string; hour: number }, at: Date) {
  const v = schema.availabilityVotes;
  const had = (await database.select().from(v).where(and(eq(v.day, day), eq(v.hour, hour), eq(v.playerId, playerId)))).length > 0;
  const r = await saveVotesTx(database, playerId, day, had ? { mark: [], unmark: [hour] } : { mark: [hour], unmark: [] }, at);
  return r.ok ? { ok: true as const, voted: !had, count: (await slotVoterIds(database, { day, hour })).length } : r;
}

describe("agenda no banco", () => {
  it("resumo da semana: pico e meus horários por dia, com a mesma regra da contagem", async () => {
    const amanha = addDays(slot.day, 1);
    for (const p of ids.slice(0, 3)) await toggle(db, p, slot, now);
    await toggle(db, ids[0], { ...slot, hour: 21 }, now);
    await toggle(db, ids[1], { day: amanha, hour: 18 }, now);
    // Quem saiu da comunidade não conta aqui, como não conta no dia.
    await db.update(schema.players).set({ isTest: true }).where(eq(schema.players.id, ids[2]));
    expect(await agendaWeek(db, [slot.day, amanha, addDays(amanha, 1)], ids[0])).toEqual([
      { day: slot.day, peak: 2, mine: 2 },
      { day: amanha, peak: 1, mine: 0 },
      { day: addDays(amanha, 1), peak: 0, mine: 0 },
    ]);
  });

  it("marca e desmarca", async () => {
    const r1 = await toggle(db, ids[0], slot, now);
    expect(r1).toMatchObject({ ok: true, voted: true, count: 1 });
    const day = await agendaDay(db, slot.day, ids[0], now);
    const h20 = day.find((h) => h.hour === 20)!;
    expect(h20).toMatchObject({ count: 1, iVoted: true, open: true, lobby: null });
    expect(h20.voters[0].nickname).toBe("j0");
    const r2 = await toggle(db, ids[0], slot, now);
    expect(r2).toMatchObject({ ok: true, voted: false, count: 0 });
  });

  it("registro do horário de cada voto só aparece depois que o horário fecha", async () => {
    await toggle(db, ids[0], slot, now);
    await toggle(db, ids[1], slot, now);
    // Grava horários conhecidos: 18:30:15 e 19:58:07 em Brasília.
    const at = (p: string, iso: string) =>
      db
        .update(schema.availabilityVotes)
        .set({ createdAt: new Date(iso) })
        .where(eq(schema.availabilityVotes.playerId, p));
    await at(ids[0], "2026-12-14T21:30:15Z");
    await at(ids[1], "2026-12-14T22:58:07Z");

    const aberto = (await agendaDay(db, slot.day, ids[0], new Date("2026-12-14T22:59:00Z"))).find((h) => h.hour === 20)!;
    expect(aberto.open).toBe(true);
    expect(aberto.voters.every((x) => x.votedAt === undefined)).toBe(true);

    // 20:00 em ponto: fecha, ninguém mexe mais e o registro aparece.
    const oito = new Date("2026-12-14T23:00:00Z");
    expect((await toggle(db, ids[2], slot, oito)).ok).toBe(false);
    expect((await toggle(db, ids[0], slot, oito)).ok).toBe(false);
    const fechado = (await agendaDay(db, slot.day, ids[0], oito)).find((h) => h.hour === 20)!;
    expect(fechado.open).toBe(false);
    expect(fechado.voters.map((x) => [x.nickname, x.votedAt])).toEqual([
      ["j0", "14/12 às 18:30:15"],
      ["j1", "14/12 às 19:58:07"],
    ]);
  });

  it("não deixa marcar horário que já começou", async () => {
    const r = await toggle(db, ids[0], slot, new Date("2026-12-14T23:05:00Z"));
    expect(r.ok).toBe(false);
  });

  it("avisa organizadores uma vez só quando bate 10", async () => {
    for (let i = 0; i < 9; i++) await toggle(db, ids[i], slot, now);
    expect(await orgNotices()).toHaveLength(0);
    const r = await toggle(db, ids[9], slot, now);
    expect(r).toMatchObject({ ok: true, count: 10 });
    expect(await orgNotices()).toHaveLength(1);
    // 11º não repete o aviso; cair para 9 e voltar ao 10 também não.
    await toggle(db, ids[10], slot, now);
    for (let i = 0; i < 3; i++) {
      await toggle(db, ids[9], slot, now);
      await toggle(db, ids[10], slot, now);
      await toggle(db, ids[9], slot, now);
      await toggle(db, ids[10], slot, now);
    }
    expect(await orgNotices()).toHaveLength(1);
    expect(await slotVoterIds(db, slot)).toHaveLength(11);
  });

  it("mostra o lobby marcado para o horário e não avisa se já existe", async () => {
    const [l] = await db
      .insert(schema.lobbies)
      .values({ createdBy: org, scheduledAt: slotStart(slot) })
      .returning({ id: schema.lobbies.id });
    for (let i = 0; i < 10; i++) await toggle(db, ids[i], slot, now);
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
    await toggle(db, ids[0], slot, now);
    await toggle(db, ids[1], slot, now);
    await toggle(db, ids[1], { day: slot.day, hour: 21 }, now);
    const s = await agendaSummary(db, slot.day, ids[0], now);
    expect(s.find((h) => h.hour === 20)).toMatchObject({ count: 2, iVoted: true, open: true });
    expect(s.find((h) => h.hour === 21)).toMatchObject({ count: 1, iVoted: false });
    expect(s.find((h) => h.hour === 15)).toMatchObject({ count: 0, iVoted: false });
  });
});

/** Grava direto na tabela, como os votos que já estavam lá quando a conta mudou. */
const rawVotes = (players: string[], at = slot) =>
  db.insert(schema.availabilityVotes).values(players.map((playerId) => ({ ...at, playerId })));
const setPlayer = (id: string, data: Partial<typeof schema.players.$inferInsert>) =>
  db.update(schema.players).set(data).where(eq(schema.players.id, id));

/** Horários que o jogador tem marcados no dia, como estão no banco. */
const hoursOf = async (day: string, id: string) =>
  (await db.select().from(schema.availabilityVotes))
    .filter((r) => r.day === day && r.playerId === id)
    .map((r) => r.hour)
    .sort((a, b) => a - b);

describe("quem conta na agenda", () => {
  it("teste, suspenso, excluído e sem conta não contam em lugar nenhum; o voto fica guardado", async () => {
    await rawVotes(ids.slice(0, 6));
    await setPlayer(ids[1], { isTest: true });
    await setPlayer(ids[2], { status: "suspended" });
    await setPlayer(ids[3], { status: "deleted" });
    await setPlayer(ids[4], { userId: null });
    const ok = [ids[0], ids[5]].sort();

    const h20 = (await agendaDay(db, slot.day, ids[0], now)).find((h) => h.hour === 20)!;
    const s20 = (await agendaSummary(db, slot.day, ids[0], now)).find((h) => h.hour === 20)!;
    expect(h20.voters.map((x) => x.id).sort()).toEqual(ok);
    expect(h20.count).toBe(2);
    expect(s20).toMatchObject({ count: 2, iVoted: true });
    expect((await slotVoterIds(db, slot)).sort()).toEqual(ok);
    expect(await toggle(db, ids[6], slot, now)).toMatchObject({ count: 3 });
    expect(await db.select().from(schema.availabilityVotes)).toHaveLength(7);

    // Voltou a ficar ativo: o voto guardado volta a contar.
    await setPlayer(ids[2], { status: "active" });
    expect(await slotVoterIds(db, slot)).toHaveLength(4);
  });

  it("voto que não conta não completa o mínimo nem dispara aviso", async () => {
    await rawVotes(ids.slice(0, 9));
    await setPlayer(ids[0], { isTest: true });
    expect(await toggle(db, ids[9], slot, now)).toMatchObject({ count: 9 });
    expect(await orgNotices()).toHaveLength(0);
    expect(await toggle(db, ids[10], slot, now)).toMatchObject({ count: 10 });
    expect(await orgNotices()).toHaveLength(1);
  });

  it("quem não participa não marca, nem um a um nem em lote", async () => {
    await setPlayer(ids[0], { status: "suspended" });
    expect((await toggle(db, ids[0], slot, now)).ok).toBe(false);
    expect((await setVotesTx(db, ids[0], slot.day, agendaHours(), true, now)).ok).toBe(false);
    expect(await db.select().from(schema.availabilityVotes)).toHaveLength(0);
  });

  it("lobby cancelado depois do mínimo: o próximo voto avisa, uma vez", async () => {
    const [l] = await db
      .insert(schema.lobbies)
      .values({ createdBy: org, scheduledAt: slotStart(slot) })
      .returning({ id: schema.lobbies.id });
    await rawVotes(ids.slice(0, 9));
    await toggle(db, ids[9], slot, now);
    expect(await orgNotices()).toHaveLength(0);
    await db.update(schema.lobbies).set({ status: "cancelled" }).where(eq(schema.lobbies.id, l.id));
    await toggle(db, ids[10], slot, now);
    expect(await orgNotices()).toHaveLength(1);
  });
});

describe("marcar e desmarcar todos", () => {
  // 17:30 em Brasília: 15h, 16h e 17h já fecharam.
  const tarde = new Date("2026-12-14T20:30:00Z");
  const at = (hour: number) => ({ day: slot.day, hour });

  it("marca só os abertos, sem alternar nem duplicar, e guarda a hora do voto antigo", async () => {
    const antes = new Date("2026-12-14T12:00:00Z");
    await db.insert(schema.availabilityVotes).values({ ...slot, playerId: ids[0], createdAt: antes });
    const r = await setVotesTx(db, ids[0], slot.day, agendaHours(), true, tarde);
    expect(r).toEqual({ ok: true, changed: [18, 19, 21, 22, 23] });
    expect(await hoursOf(slot.day, ids[0])).toEqual([18, 19, 20, 21, 22, 23]);
    const [old] = await db.select().from(schema.availabilityVotes).where(eq(schema.availabilityVotes.hour, 20));
    expect(old.createdAt).toEqual(antes);
    expect(await setVotesTx(db, ids[0], slot.day, agendaHours(), true, tarde)).toEqual({ ok: true, changed: [] });
  });

  it("desmarca só os meus e só os abertos", async () => {
    await rawVotes([ids[0]], at(16));
    await rawVotes([ids[0], ids[1]], at(19));
    await rawVotes([ids[0], ids[1]], at(20));
    const r = await setVotesTx(db, ids[0], slot.day, agendaHours(), false, tarde);
    expect(r).toEqual({ ok: true, changed: [19, 20] });
    expect(await hoursOf(slot.day, ids[0])).toEqual([16]);
    expect(await hoursOf(slot.day, ids[1])).toEqual([19, 20]);
  });

  it("dia todo fechado: recusa e não muda nada", async () => {
    await rawVotes([ids[0]]);
    const fim = new Date("2026-12-15T02:30:00Z");
    expect((await setVotesTx(db, ids[0], slot.day, agendaHours(), false, fim)).ok).toBe(false);
    expect(await hoursOf(slot.day, ids[0])).toEqual([20]);
  });

  it("em lote também avisa o organizador, uma vez por horário que bateu 10", async () => {
    await rawVotes(ids.slice(0, 9), at(20));
    await rawVotes(ids.slice(0, 9), at(21));
    await setVotesTx(db, ids[9], slot.day, agendaHours(), true, now);
    expect((await orgNotices()).map((n) => n.href).sort()).toEqual([
      "/agenda?dia=2026-12-14#20h",
      "/agenda?dia=2026-12-14#21h",
    ]);
    await setVotesTx(db, ids[9], slot.day, agendaHours(), false, now);
    await setVotesTx(db, ids[9], slot.day, agendaHours(), true, now);
    expect(await orgNotices()).toHaveLength(2);
  });
});

describe("copiar para amanhã", () => {
  const amanha = addDays(slot.day, 1);

  it("soma os horários de hoje (mesmo os já fechados) aos de amanhã, sem duplicar nem remover", async () => {
    for (const hour of [18, 20, 21]) await rawVotes([ids[0]], { day: slot.day, hour });
    for (const hour of [15, 20]) await rawVotes([ids[0]], { day: amanha, hour });
    const noite = new Date("2026-12-14T23:30:00Z"); // 20:30
    const r = await copyTodayTx(db, ids[0], amanha, [18, 20, 21], noite);
    expect(r).toEqual({ ok: true, changed: [18, 21] });
    expect(await hoursOf(amanha, ids[0])).toEqual([15, 18, 20, 21]);
    expect(await hoursOf(slot.day, ids[0])).toEqual([18, 20, 21]);
  });

  it("só copia o que foi confirmado e que está mesmo marcado hoje", async () => {
    for (const hour of [18, 20]) await rawVotes([ids[0]], { day: slot.day, hour });
    await copyTodayTx(db, ids[0], amanha, [20, 22], now);
    expect(await hoursOf(amanha, ids[0])).toEqual([20]);
    expect((await copyTodayTx(db, ids[1], amanha, [20], now)).ok).toBe(false);
    expect(await hoursOf(amanha, ids[1])).toEqual([]);
  });

  it("o dia virou entre abrir a tela e confirmar: recusa em vez de copiar para a data errada", async () => {
    await rawVotes([ids[0]], slot);
    await rawVotes([ids[0]], { day: amanha, hour: 20 });
    const virou = new Date("2026-12-15T03:00:00Z"); // 00:00 do dia 15
    expect((await copyTodayTx(db, ids[0], amanha, [20], virou)).ok).toBe(false);
    expect(await hoursOf(addDays(amanha, 1), ids[0])).toEqual([]);
    // Um instante antes ainda vale.
    expect((await copyTodayTx(db, ids[0], amanha, [20], new Date(virou.getTime() - 1))).ok).toBe(true);
  });
});

describe("estado do lobby no horário", () => {
  it("separa vagas, fila e onde eu estou; voto não conta como vaga", async () => {
    const [l] = await db
      .insert(schema.lobbies)
      .values({ createdBy: org, scheduledAt: slotStart(slot), status: "full" })
      .returning({ id: schema.lobbies.id });
    await db.insert(schema.lobbyPlayers).values(
      ids.map((playerId, i) => ({ lobbyId: l.id, playerId, waitlist: i === 10 })),
    );
    await rawVotes(ids.slice(0, 2));
    const lobbyFor = async (id: string) => (await agendaDay(db, slot.day, id, now)).find((h) => h.hour === 20)!;
    expect(await lobbyFor(ids[0])).toMatchObject({ count: 2, lobby: { players: 10, waiting: 1, mine: "in" } });
    expect((await lobbyFor(ids[10])).lobby).toMatchObject({ mine: "queue" });
    expect((await lobbyFor(org)).lobby).toMatchObject({ mine: null });
  });
});

describe("salvar a seleção da grade", () => {
  const minhas = async (p: string) =>
    (await db.select().from(schema.availabilityVotes).where(eq(schema.availabilityVotes.playerId, p)))
      .map((r) => r.hour)
      .sort((a, b) => a - b);

  it("marca e desmarca juntos, sem mexer no que ficou de fora nem no voto dos outros", async () => {
    await setVotesTx(db, ids[0], slot.day, [18, 20], true, now);
    await setVotesTx(db, ids[1], slot.day, [18], true, now);
    expect(await saveVotesTx(db, ids[0], slot.day, { mark: [21, 22], unmark: [18] }, now)).toEqual({ ok: true, changed: [18, 21, 22] });
    expect(await minhas(ids[0])).toEqual([20, 21, 22]);
    expect(await minhas(ids[1])).toEqual([18]);
    // Salvar de novo a mesma coisa (toque duplo, outra aba) não duplica nem avisa.
    expect(await saveVotesTx(db, ids[0], slot.day, { mark: [21, 22], unmark: [18] }, now)).toEqual({ ok: true, changed: [] });
  });

  it("se um horário fechou enquanto a pessoa escolhia, nada é gravado", async () => {
    await setVotesTx(db, ids[0], slot.day, [20], true, now);
    const r = await saveVotesTx(db, ids[0], slot.day, { mark: [18, 22], unmark: [20] }, slotStart({ ...slot, hour: 18 }));
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("18h já fechou. Nada foi salvo") });
    expect(await minhas(ids[0])).toEqual([20]);
    // Tela atrasada: só o horário que fechou, sem mandar salvar de novo.
    expect(await saveVotesTx(db, ids[0], slot.day, { mark: [18], unmark: [] }, slotStart({ ...slot, hour: 18 }))).toEqual({
      ok: false,
      error: "18h já fechou. Nada foi salvo.",
    });
  });

  it("quem não pode participar não grava nada", async () => {
    await db.update(schema.players).set({ isTest: true }).where(eq(schema.players.id, ids[0]));
    expect((await saveVotesTx(db, ids[0], slot.day, { mark: [20], unmark: [] }, now)).ok).toBe(false);
    expect(await minhas(ids[0])).toEqual([]);
  });

  it("bater o mínimo pela grade avisa o organizador uma vez só", async () => {
    for (const p of ids.slice(0, 9)) await setVotesTx(db, p, slot.day, [20, 21], true, now);
    await saveVotesTx(db, ids[9], slot.day, { mark: [20, 21], unmark: [] }, now);
    expect(await orgNotices()).toHaveLength(2);
    await saveVotesTx(db, ids[9], slot.day, { mark: [22], unmark: [20] }, now);
    await saveVotesTx(db, ids[9], slot.day, { mark: [20], unmark: [22] }, now);
    expect(await orgNotices()).toHaveLength(2);
  });
});
