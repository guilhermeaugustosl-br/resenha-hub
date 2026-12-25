/**
 * Agenda de disponibilidade no banco. Ver regras em ./agenda.ts.
 *
 * Todo voto lido aqui passa por `isActiveMember` (./members.ts): contagem,
 * nomes, resumo do início, mínimo de 10 e quem recebe aviso usam a mesma regra.
 * O voto de quem não passa fica guardado, só não conta.
 */
import { and, asc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { addDays, AGENDA, agendaHours, brNow, canVote, hoursText, isAgendaHour, slotOf, slotStart, voteTimeLabel, type Slot } from "./agenda";
import type { AnyDb } from "./lobby-db";
import { isActiveMember } from "./members";
import { agendaFullText, agendaSlotHref } from "./notifications";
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
export type AgendaLobby = {
  id: string;
  status: string;
  /** Vagas confirmadas (não são os votos da agenda). */
  players: number;
  maxPlayers: number;
  waiting: number;
  /** Onde eu estou nesse lobby. */
  mine: "in" | "queue" | null;
};
export type AgendaHour = {
  hour: number;
  count: number;
  voters: AgendaVoter[];
  iVoted: boolean;
  open: boolean;
  lobby: AgendaLobby | null;
};

/** Lobbies (não cancelados) marcados para algum horário da agenda do dia, por hora. */
async function lobbiesOfDay(db: AnyDb, day: string, meId: string | null = null): Promise<Map<number, AgendaLobby>> {
  const l = schema.lobbies;
  const lp = schema.lobbyPlayers;
  const rows = await db
    .select({
      id: l.id,
      status: l.status,
      scheduledAt: l.scheduledAt,
      maxPlayers: l.maxPlayers,
      players: sql<number>`(select count(*)::int from ${lp} where ${lp.lobbyId} = ${l.id} and not ${lp.waitlist})`,
      waiting: sql<number>`(select count(*)::int from ${lp} where ${lp.lobbyId} = ${l.id} and ${lp.waitlist})`,
      myWaitlist: sql<boolean | null>`(select ${lp.waitlist} from ${lp} where ${lp.lobbyId} = ${l.id} and ${lp.playerId} = ${meId}::uuid)`,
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
    out.set(s.hour, {
      id: r.id,
      status: r.status,
      players: Number(r.players),
      maxPlayers: r.maxPlayers,
      waiting: Number(r.waiting),
      mine: r.myWaitlist === null ? null : r.myWaitlist ? "queue" : "in",
    });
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
    .where(and(eq(v.day, day), isActiveMember()))
    .orderBy(asc(v.createdAt));
  const lobbies = await lobbiesOfDay(db, day, meId);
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

/** Contagem por dia e horário, e se eu marquei, numa consulta só. */
const hourCounts = (db: AnyDb, days: string[], meId: string) =>
  db
    .select({
      day: v.day,
      hour: v.hour,
      count: sql<number>`count(*)::int`,
      mine: sql<boolean>`bool_or(${v.playerId} = ${meId})`,
    })
    .from(v)
    .innerJoin(schema.players, eq(schema.players.id, v.playerId))
    .where(and(inArray(v.day, days), isActiveMember()))
    .groupBy(v.day, v.hour);

/** Resumo leve de um dia, para o início. */
export async function agendaSummary(db: AnyDb, day: string, meId: string, now: Date = new Date()): Promise<AgendaSummaryHour[]> {
  const rows = await hourCounts(db, [day], meId);
  return agendaHours().map((hour) => {
    const r = rows.find((x) => x.hour === hour);
    return { hour, count: Number(r?.count ?? 0), iVoted: !!r?.mine, open: canVote({ day, hour }, now) };
  });
}

export type AgendaDaySummary = {
  day: string;
  /** Interessados no horário mais cheio do dia. */
  peak: number;
  /** Quantos horários eu marquei. */
  mine: number;
};

/** Resumo leve de vários dias (a faixa da semana), na ordem pedida. */
export async function agendaWeek(db: AnyDb, days: string[], meId: string): Promise<AgendaDaySummary[]> {
  const rows = (await hourCounts(db, days, meId)).filter((r) => isAgendaHour(r.hour));
  return days.map((day) => {
    const slots = rows.filter((r) => r.day === day);
    return {
      day,
      peak: Math.max(0, ...slots.map((r) => Number(r.count))),
      mine: slots.filter((r) => r.mine).length,
    };
  });
}

/** Quem marcou um horário (para avisar quando o lobby abrir). */
export async function slotVoterIds(db: AnyDb, slot: Slot): Promise<string[]> {
  const rows = await db
    .select({ id: v.playerId })
    .from(v)
    .innerJoin(schema.players, eq(schema.players.id, v.playerId))
    .where(and(eq(v.day, slot.day), eq(v.hour, slot.hour), isActiveMember()));
  return rows.map((r) => r.id);
}

/** Horários que eu marquei num dia, em ordem. */
export async function myHours(db: AnyDb, day: string, playerId: string): Promise<number[]> {
  const rows = await db
    .select({ hour: v.hour })
    .from(v)
    .where(and(eq(v.day, day), eq(v.playerId, playerId)))
    .orderBy(asc(v.hour));
  return rows.map((r) => r.hour);
}

const CLOSED = "Esse horário já fechou.";
const NOT_ELIGIBLE = "Sua conta não pode marcar horários na agenda.";

/** Um por vez por horário: contagem e aviso de "bateu 10" não se atropelam. */
const lockSlot = (tx: AnyDb, slot: Slot) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`agenda:${slot.day}:${slot.hour}`}))`);

async function canParticipate(tx: AnyDb, playerId: string): Promise<boolean> {
  const p = schema.players;
  const [row] = await tx.select({ id: p.id }).from(p).where(and(eq(p.id, playerId), isActiveMember()));
  return !!row;
}

/**
 * Depois de um voto novo: com o mínimo atingido e sem lobby no horário, avisa
 * organizadores e admins. Cada um recebe no máximo um aviso por horário, mesmo
 * que a contagem caia e volte a bater o mínimo.
 */
async function notifyIfReachedTx(tx: AnyDb, slot: Slot, count: number, now: Date): Promise<void> {
  if (count < AGENDA.minPlayers) return;
  const lobby = (await lobbiesOfDay(tx, slot.day)).get(slot.hour);
  if (lobby && lobby.status !== "finished") return;
  const p = schema.players;
  const n = schema.notifications;
  const orgs = await tx
    .select({ id: p.id })
    .from(p)
    .where(and(inArray(p.role, ["organizer", "admin", "superadmin"]), isActiveMember()));
  const told = await tx
    .select({ id: n.playerId })
    .from(n)
    .where(and(eq(n.kind, "agenda_full"), eq(n.href, agendaSlotHref(slot))));
  const already = new Set(told.map((r) => r.id));
  await notifyManyTx(
    tx,
    orgs.map((o) => o.id).filter((id) => !already.has(id)),
    agendaFullText(slot, count, now),
  );
}

export type VoteResult = { ok: true; voted: boolean; count: number; reached: boolean } | { ok: false; error: string };

/** Marca ou desmarca um horário. */
export async function toggleVoteTx(db: AnyDb, playerId: string, slot: Slot, now: Date = new Date()): Promise<VoteResult> {
  if (!canVote(slot, now)) return { ok: false, error: CLOSED };
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    await lockSlot(tx, slot);
    if (!(await canParticipate(tx, playerId))) return { ok: false as const, error: NOT_ELIGIBLE };
    const where = and(eq(v.day, slot.day), eq(v.hour, slot.hour), eq(v.playerId, playerId));
    const removed = await tx.delete(v).where(where).returning({ p: v.playerId });
    const voted = removed.length === 0;
    if (voted) await tx.insert(v).values({ day: slot.day, hour: slot.hour, playerId });
    const count = (await slotVoterIds(tx, slot)).length;
    if (voted) await notifyIfReachedTx(tx, slot, count, now);
    return { ok: true as const, voted, count, reached: voted && count >= AGENDA.minPlayers };
  });
}

export type BatchResult = { ok: true; changed: number[] } | { ok: false; error: string };

/**
 * Único lugar que grava votos em lote, numa transação só: tudo ou nada. Não
 * alterna: horário que já está como pedido fica intacto, com a hora original do
 * voto. Quem chama já conferiu que os horários estão abertos.
 */
async function writeVotesTx(db: AnyDb, playerId: string, day: string, mark: number[], unmark: number[], now: Date): Promise<BatchResult> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    // Sempre na mesma ordem: duas operações em lote não travam uma à outra.
    for (const hour of [...new Set([...mark, ...unmark])].sort((a, b) => a - b)) await lockSlot(tx, { day, hour });
    if (!(await canParticipate(tx, playerId))) return { ok: false as const, error: NOT_ELIGIBLE };
    const removed = unmark.length
      ? await tx
          .delete(v)
          .where(and(eq(v.day, day), eq(v.playerId, playerId), inArray(v.hour, unmark)))
          .returning({ hour: v.hour })
      : [];
    const added = mark.length
      ? await tx
          .insert(v)
          .values(mark.map((hour) => ({ day, hour, playerId })))
          .onConflictDoNothing()
          .returning({ hour: v.hour })
      : [];
    const byHour = (rows: { hour: number }[]) => rows.map((r) => r.hour).sort((a, b) => a - b);
    for (const hour of byHour(added)) await notifyIfReachedTx(tx, { day, hour }, (await slotVoterIds(tx, { day, hour })).length, now);
    return { ok: true as const, changed: byHour([...added, ...removed]) };
  });
}

/** Deixa vários horários do dia marcados ou desmarcados. Horários fechados são ignorados. `changed` = o que mudou. */
export async function setVotesTx(
  db: AnyDb,
  playerId: string,
  day: string,
  hours: number[],
  marked: boolean,
  now: Date = new Date(),
): Promise<BatchResult> {
  const open = [...new Set(hours)].filter((hour) => canVote({ day, hour }, now));
  if (!open.length) return { ok: false, error: "Esses horários já fecharam." };
  return writeVotesTx(db, playerId, day, marked ? open : [], marked ? [] : open, now);
}

/**
 * Salva a seleção da grade: marca uns e desmarca outros na mesma transação. Se
 * algum horário fechou enquanto a pessoa escolhia, nada é gravado.
 */
export async function saveVotesTx(
  db: AnyDb,
  playerId: string,
  day: string,
  { mark, unmark }: { mark: number[]; unmark: number[] },
  now: Date = new Date(),
): Promise<BatchResult> {
  const hours = [...mark, ...unmark];
  if (!hours.length || new Set(hours).size !== hours.length) return { ok: false, error: "Seleção inválida." };
  const closed = hours.filter((hour) => !canVote({ day, hour }, now)).sort((a, b) => a - b);
  if (closed.length)
    return { ok: false, error: `${hoursText(closed)} já ${closed.length === 1 ? "fechou" : "fecharam"}. Nada foi salvo: confira e salve de novo.` };
  return writeVotesTx(db, playerId, day, mark, unmark, now);
}

/**
 * Repete amanhã os horários de hoje que o jogador confirmou na tela. Só soma:
 * o que ele já marcou amanhã continua. Hora que ele não marcou hoje é ignorada.
 * `target` é o amanhã que a tela mostrava: conferido com o mesmo relógio que
 * escolhe o "hoje", para a virada do dia não copiar para a data errada.
 */
export async function copyTodayTx(
  db: AnyDb,
  playerId: string,
  target: string,
  hours: number[],
  now: Date = new Date(),
): Promise<BatchResult> {
  const today = brNow(now).day;
  if (target !== addDays(today, 1)) return { ok: false, error: "O dia virou. Recarregue a página e tente de novo." };
  const mine = (await myHours(db, today, playerId)).filter((h) => hours.includes(h));
  if (!mine.length) return { ok: false, error: "Você não tem mais esses horários marcados hoje." };
  return setVotesTx(db, playerId, target, mine, true, now);
}
