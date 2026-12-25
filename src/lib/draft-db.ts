/**
 * Draft dos capitães no banco. Tudo com o lobby travado (FOR UPDATE), então
 * dois cliques ao mesmo tempo nunca escolhem duas vezes; as chaves únicas
 * (rodada+time no par ou ímpar, jogador e número da escolha no draft) seguram
 * de novo no banco.
 */
import { and, count, eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { winChance } from "./balance";
import { other, parityWinner, pickTurn, validNumber } from "./draft";
import { lockLobby, type AnyDb } from "./lobby-db";
import type { Team } from "./veto";

type Result = { ok: true; revealed?: boolean; done?: boolean } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });

async function draftContext(tx: AnyDb, lobbyId: string) {
  const lobby = await lockLobby(tx, lobbyId);
  if (!lobby) return { error: "Lobby não encontrado." } as const;
  if (lobby.status !== "balancing") return { error: "Os times não estão em montagem." } as const;
  const [match] = await tx.select().from(schema.matches).where(eq(schema.matches.lobbyId, lobbyId)).limit(1);
  if (!match || match.teamMode !== "draft") return { error: "Este lobby não está no modo draft." } as const;
  const [draft] = await tx.select().from(schema.matchDrafts).where(eq(schema.matchDrafts.matchId, match.id)).limit(1);
  if (!draft) return { error: "Draft não encontrado." } as const;
  return { lobby, match, draft } as const;
}

function teamOfCaptain(m: { captainA: string | null; captainB: string | null }, playerId: string): Team | null {
  return m.captainA === playerId ? "A" : m.captainB === playerId ? "B" : null;
}

/** Capitão manda o número secreto (1 a 5). Uma vez por rodada. */
export async function submitParityTx(
  db: AnyDb,
  lobbyId: string,
  playerId: string,
  number: number,
  now = new Date(),
): Promise<Result> {
  if (!validNumber(number)) return fail("Escolha um número de 1 a 5.");
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const c = await draftContext(tx, lobbyId);
    if ("error" in c) return fail(c.error!);
    const { match, draft } = c;
    if (draft.phase !== "parity") return fail("O par ou ímpar já foi decidido.");
    const team = teamOfCaptain(match, playerId);
    if (!team) return fail("Só os capitães jogam o par ou ímpar.");
    const ins = await tx
      .insert(schema.matchDraftChoices)
      .values({ matchId: match.id, round: draft.round, team, playerId, number })
      .onConflictDoNothing()
      .returning({ team: schema.matchDraftChoices.team });
    if (!ins.length) return fail("Você já escolheu nesta rodada.");
    const chosen = { A: draft.chosenA || team === "A", B: draft.chosenB || team === "B" };
    // Sem o número: ele só fica público depois que os dois escolhem.
    await tx.insert(schema.auditLog).values({
      actorId: playerId,
      action: "draft.parity_chosen",
      entity: "lobbies",
      entityId: lobbyId,
      data: { round: draft.round, team },
    });
    if (!(chosen.A && chosen.B)) {
      await tx
        .update(schema.matchDrafts)
        .set({ chosenA: chosen.A, chosenB: chosen.B, updatedAt: now })
        .where(eq(schema.matchDrafts.matchId, match.id));
      return { ok: true };
    }
    const rows = await tx
      .select({ team: schema.matchDraftChoices.team, number: schema.matchDraftChoices.number })
      .from(schema.matchDraftChoices)
      .where(and(eq(schema.matchDraftChoices.matchId, match.id), eq(schema.matchDraftChoices.round, draft.round)));
    const a = rows.find((r) => r.team === "A")!.number;
    const b = rows.find((r) => r.team === "B")!.number;
    const first = parityWinner(a, b, draft.evenTeam);
    await tx
      .update(schema.matchDrafts)
      .set({
        chosenA: true,
        chosenB: true,
        numberA: a,
        numberB: b,
        firstPick: first,
        revealedAt: now,
        phase: "picking",
        updatedAt: now,
      })
      .where(eq(schema.matchDrafts.matchId, match.id));
    await tx.insert(schema.auditLog).values({
      actorId: playerId,
      action: "draft.parity_revealed",
      entity: "lobbies",
      entityId: lobbyId,
      data: { round: draft.round, numberA: a, numberB: b, evenTeam: draft.evenTeam, firstPick: first },
    });
    return { ok: true, revealed: true };
  });
}

/** Organizador reinicia o par ou ímpar (antes da 1ª escolha de jogador). Fica no audit_log. */
export async function resetParityTx(db: AnyDb, lobbyId: string, actorId: string, now = new Date()): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const c = await draftContext(tx, lobbyId);
    if ("error" in c) return fail(c.error!);
    const [{ n }] = await tx
      .select({ n: count() })
      .from(schema.matchDraftPicks)
      .where(eq(schema.matchDraftPicks.matchId, c.match.id));
    if (n > 0) return fail("O draft já começou. Para refazer, desfaça os times.");
    await tx
      .update(schema.matchDrafts)
      .set({
        round: c.draft.round + 1,
        phase: "parity",
        chosenA: false,
        chosenB: false,
        numberA: null,
        numberB: null,
        firstPick: null,
        revealedAt: null,
        updatedAt: now,
      })
      .where(eq(schema.matchDrafts.matchId, c.match.id));
    await tx.insert(schema.auditLog).values({
      actorId,
      action: "draft.parity_reset",
      entity: "lobbies",
      entityId: lobbyId,
      data: { round: c.draft.round },
    });
    return { ok: true };
  });
}

/**
 * O que o capitão tinha na tela ao escolher: a partida (draft refeito é outra)
 * e o número da escolha (1 a 8).
 */
export type DraftPick = { playerId: string; matchId: string; pickNo: number };

/**
 * Capitão da vez escolhe um jogador disponível do lobby. "É a sua vez" não
 * basta: um pedido que atrasou no caminho pode chegar na vez seguinte do mesmo
 * capitão, então ele só vale para a escolha em que foi feito.
 */
export async function draftPickTx(
  db: AnyDb,
  lobbyId: string,
  actorId: string,
  { playerId, matchId, pickNo }: DraftPick,
  now = new Date(),
): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const c = await draftContext(tx, lobbyId);
    if ("error" in c) return fail(c.error!);
    const { lobby, match, draft } = c;
    if (draft.phase === "parity") return fail("Primeiro o par ou ímpar.");
    if (draft.phase === "done" || !draft.firstPick) return fail("O draft já terminou.");
    const mine = teamOfCaptain(match, actorId);
    if (!mine) return fail("Só os capitães escolhem.");
    const [{ n }] = await tx
      .select({ n: count() })
      .from(schema.matchDraftPicks)
      .where(eq(schema.matchDraftPicks.matchId, match.id));
    const turn = pickTurn(draft.firstPick, n);
    if (turn !== mine) return fail("Não é a sua vez.");
    if (matchId !== match.id || pickNo !== n + 1)
      return fail("Esta escolha chegou atrasada e não valeu. Confira os times e escolha de novo.");

    const [target] = await tx
      .select({ mu: schema.players.ratingMu, sigma: schema.players.ratingSigma })
      .from(schema.lobbyPlayers)
      .innerJoin(schema.players, eq(schema.players.id, schema.lobbyPlayers.playerId))
      .where(
        and(
          eq(schema.lobbyPlayers.lobbyId, lobbyId),
          eq(schema.lobbyPlayers.playerId, playerId),
          eq(schema.lobbyPlayers.waitlist, false),
        ),
      )
      .limit(1);
    if (!target) return fail("Esse jogador não está no lobby.");
    const inserted = await tx
      .insert(schema.matchPlayers)
      .values({ matchId: match.id, playerId, team: mine, muBefore: target.mu, sigmaBefore: target.sigma })
      .onConflictDoNothing()
      .returning({ id: schema.matchPlayers.playerId });
    if (!inserted.length) return fail("Esse jogador já foi escolhido.");
    await tx
      .insert(schema.matchDraftPicks)
      .values({ matchId: match.id, pickNo: n + 1, team: mine, playerId, pickedBy: actorId, createdAt: now });
    await tx.insert(schema.auditLog).values({
      actorId,
      action: "draft.pick",
      entity: "lobbies",
      entityId: lobbyId,
      data: { pickNo: n + 1, team: mine, playerId },
    });

    const teams = await tx
      .select({ id: schema.matchPlayers.playerId, team: schema.matchPlayers.team, mu: schema.matchPlayers.muBefore, sigma: schema.matchPlayers.sigmaBefore })
      .from(schema.matchPlayers)
      .where(eq(schema.matchPlayers.matchId, match.id));
    const done = teams.length >= lobby.maxPlayers;
    await tx
      .update(schema.matchDrafts)
      .set({ phase: done ? "done" : "picking", updatedAt: now })
      .where(eq(schema.matchDrafts.matchId, match.id));
    // Toca a linha da partida para todos recarregarem (e guarda a chance de vitória no fim).
    await tx
      .update(schema.matches)
      .set({
        predictedWinA: done
          ? winChance(teams.filter((x) => x.team === "A"), teams.filter((x) => x.team === "B"))
          : null,
      })
      .where(eq(schema.matches.id, match.id));
    return { ok: true, done };
  });
}

export async function draftView(db: AnyDb, matchId: string, meTeam: Team | null) {
  const [draft] = await db.select().from(schema.matchDrafts).where(eq(schema.matchDrafts.matchId, matchId)).limit(1);
  if (!draft) return null;
  const picks = await db
    .select({ pickNo: schema.matchDraftPicks.pickNo, team: schema.matchDraftPicks.team, playerId: schema.matchDraftPicks.playerId })
    .from(schema.matchDraftPicks)
    .where(eq(schema.matchDraftPicks.matchId, matchId))
    .orderBy(schema.matchDraftPicks.pickNo);
  // O próprio capitão vê o número que mandou; ninguém vê o do outro antes da revelação.
  let myNumber: number | null = null;
  if (meTeam && draft.phase === "parity") {
    const [c] = await db
      .select({ number: schema.matchDraftChoices.number })
      .from(schema.matchDraftChoices)
      .where(
        and(
          eq(schema.matchDraftChoices.matchId, matchId),
          eq(schema.matchDraftChoices.round, draft.round),
          eq(schema.matchDraftChoices.team, meTeam),
        ),
      );
    myNumber = c?.number ?? null;
  }
  return {
    phase: draft.phase as "parity" | "picking" | "done",
    round: draft.round,
    evenTeam: draft.evenTeam,
    oddTeam: other(draft.evenTeam),
    chosen: { A: draft.chosenA, B: draft.chosenB },
    numbers: draft.revealedAt ? { A: draft.numberA, B: draft.numberB } : null,
    firstPick: draft.firstPick,
    turn: draft.phase === "picking" && draft.firstPick ? pickTurn(draft.firstPick, picks.length) : null,
    picks,
    myNumber,
  };
}
export type DraftView = NonNullable<Awaited<ReturnType<typeof draftView>>>;
