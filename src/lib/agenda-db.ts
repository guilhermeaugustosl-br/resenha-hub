/**
 * Agenda de disponibilidade no banco. Ver regras em ./agenda.ts.
 */
import { and, asc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { addDays, AGENDA, agendaHours, canVote, slotOf, slotStart, voteTimeLabel, type Slot } from "./agenda";
import type { AnyDb } from "./lobby-db";
import { agendaFullText } from "./notifications";
import { notifyManyTx } from "./notifications-db";

const v = schema.availabilityVotes;

export type AgendaVoter = {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  /**
   * Quando marcou ("14/12 às 19:58:07"). Só vem depois que o horário fecha:
   * é o registro para conferência. Desmarcar e marcar de novo vale o último.
   */
  votedAt?: string;
};
export type AgendaLobby = { id: string; status: string; players: number; maxPlayers: number };
export type AgendaHour = {
  hour: number;
  count: number;
  voters: AgendaVoter[];
  iVoted: boolean;
  open: boolean;
  lobby: AgendaLobby | null;
};

/** Lobbies (não cancelados) marcados para algum horário da agenda do dia, por hora. */
async function lobbiesOfDay(db: AnyDb, day: string): Promise<Map<number, AgendaLobby>> {
  const l = schema.lobbies;
  const lp = schema.lobbyPlayers;
  const rows = await db
    .select({
      id: l.id,
      status: l.status,
      scheduledAt: l.scheduledAt,
      maxPlayers: l.maxPlayers,
      players: sql<number>`(select count(*)::int from ${lp} where ${lp.lobbyId} = ${l.id} and not ${lp.waitlist})`,
    })
    .from(l)
    .where(
      and(
        ne(l.status, "cancelled"),
        gte(l.scheduledAt, slotStart({ day, hour: 0 })),
        lt(l.scheduledAt, slotStart({ day: addDays(day, 1), hour: 0 })),
      ),
    )
    .orderBy(asc(l.createdAt));
  const out = new Map<number, AgendaLobby>();
  for (const r of rows) {
    const s = r.scheduledAt && slotOf(r.scheduledAt);
    // Se houver mais de um no mesmo horário, mostra o que ainda está rolando.
    if (!s || (out.has(s.hour) && r.status === "finished")) continue;
    out.set(s.hour, { id: r.id, status: r.status, players: Number(r.players), maxPlayers: r.maxPlayers });
  }
  return out;
}

/** A agenda de um dia, horário por horário, com quem marcou. */
export async function agendaDay(db: AnyDb, day: string, meId: string, now: Date = new Date()): Promise<AgendaHour[]> {
  const p = schema.players;
  // Em sequência, não em paralelo: o pool de conexões é pequeno (ver incidente 14/12).
  const votes = await db
    .select({ hour: v.hour, id: p.id, nickname: p.nickname, avatarUrl: p.avatarUrl, createdAt: v.createdAt })
    .from(v)
    .innerJoin(p, eq(p.id, v.playerId))
    .where(and(eq(v.day, day), eq(p.status, "active")))
    .orderBy(asc(v.createdAt));
  const lobbies = await lobbiesOfDay(db, day);
  return agendaHours().map((hour) => {
    const open = canVote({ day, hour }, now);
    const voters = votes
      .filter((r) => r.hour === hour)
      .map(({ id, nickname, avatarUrl, createdAt }) =>
        open ? { id, nickname, avatarUrl } : { id, nickname, avatarUrl, votedAt: voteTimeLabel(createdAt) },
      );
    return {
      hour,
      count: voters.length,
      voters,
      iVoted: voters.some((x) => x.id === meId),
      open,
      lobby: lobbies.get(hour) ?? null,
    };
  });
}

export type AgendaSummaryHour = { hour: number; count: number; iVoted: boolean; open: boolean };

/** Resumo leve para o início: uma consulta só (contagem por horário e se eu marquei). */
export async function agendaSummary(db: AnyDb, day: string, meId: string, now: Date = new Date()): Promise<AgendaSummaryHour[]> {
  const rows = await db
    .select({
      hour: v.hour,
      count: sql<number>`count(*)::int`,
      mine: sql<boolean>`bool_or(${v.playerId} = ${meId})`,
    })
    .from(v)
    .where(eq(v.day, day))
    .groupBy(v.hour);
  return agendaHours().map((hour) => {
    const r = rows.find((x) => x.hour === hour);
    return { hour, count: Number(r?.count ?? 0), iVoted: !!r?.mine, open: canVote({ day, hour }, now) };
  });
}

/** Quem marcou um horário (para avisar quando o lobby abrir). */
export async function slotVoterIds(db: AnyDb, slot: Slot): Promise<string[]> {
  const rows = await db
    .select({ id: v.playerId })
    .from(v)
    .where(and(eq(v.day, slot.day), eq(v.hour, slot.hour)));
  return rows.map((r) => r.id);
}

export type VoteResult = { ok: true; voted: boolean; count: number; reached: boolean } | { ok: false; error: string };

/**
 * Marca ou desmarca o horário. Quando a marcação faz o horário chegar no
 * mínimo (e ainda não há lobby para ele), avisa organizadores e admins.
 */
export async function toggleVoteTx(db: AnyDb, playerId: string, slot: Slot, now: Date = new Date()): Promise<VoteResult> {
  if (!canVote(slot, now)) return { ok: false, error: "Esse horário já fechou." };
  return db.transaction(async (tx) => {
    // Um por vez por horário, para o aviso de "bateu 10" sair uma vez só.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`agenda:${slot.day}:${slot.hour}`}))`);
    const where = and(eq(v.day, slot.day), eq(v.hour, slot.hour), eq(v.playerId, playerId));
    const removed = await tx.delete(v).where(where).returning({ p: v.playerId });
    if (!removed.length) await tx.insert(v).values({ day: slot.day, hour: slot.hour, playerId });
    const [{ count }] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(v)
      .where(and(eq(v.day, slot.day), eq(v.hour, slot.hour)));
    const n = Number(count);
    const voted = removed.length === 0;
    const reached = voted && n === AGENDA.minPlayers;
    if (reached) {
      const lobbies = await lobbiesOfDay(tx as AnyDb, slot.day);
      const lobby = lobbies.get(slot.hour);
      if (!lobby || lobby.status === "finished") {
        const p = schema.players;
        const orgs = await tx
          .select({ id: p.id })
          .from(p)
          .where(and(inArray(p.role, ["organizer", "admin", "superadmin"]), eq(p.status, "active")));
        await notifyManyTx(
          tx as AnyDb,
          orgs.map((o) => o.id),
          agendaFullText(slot, n, now),
        );
      }
    }
    return { ok: true as const, voted, count: n, reached };
  });
}

