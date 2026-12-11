/** Placar e fechamento da partida no banco, com o lobby travado (FOR UPDATE). */
import { and, eq, inArray } from "drizzle-orm";
import * as schema from "@/db/schema";
import { lockRatings } from "./correction-db";
import { lockLobby, type AnyDb } from "./lobby-db";
import { finishedText } from "./notifications";
import { notifyNewAchievements, notifyTx } from "./notifications-db";
import { rateMatch, seriesWinner, validScore } from "./result";

type Result = { ok: true } | { ok: false; error: string };

async function liveMatch(tx: AnyDb, lobbyId: string) {
  const lobby = await lockLobby(tx, lobbyId);
  if (lobby?.status !== "live") return null;
  const [match] = await tx
    .select()
    .from(schema.matches)
    .where(eq(schema.matches.lobbyId, lobbyId))
    .limit(1);
  return match ?? null;
}

/** Grava (ou corrige) o placar de um mapa enquanto a partida está em jogo. */
export async function saveMapScoreTx(
  db: AnyDb,
  lobbyId: string,
  order: number,
  scoreA: number,
  scoreB: number,
): Promise<Result> {
  const bad = validScore(scoreA, scoreB);
  if (bad) return { ok: false, error: bad };
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const match = await liveMatch(tx, lobbyId);
    if (!match) return { ok: false, error: "A partida não está em jogo." };
    const mm = schema.matchMaps;
    const updated = await tx
      .update(mm)
      .set({ scoreA, scoreB })
      .where(and(eq(mm.matchId, match.id), eq(mm.order, order)))
      .returning({ order: mm.order });
    return updated.length
      ? { ok: true }
      : { ok: false, error: "Mapa não encontrado." };
  });
}

/**
 * Encerra a partida: define o vencedor pelo placar, atualiza a nota de cada
 * jogador (OpenSkill) a partir da nota ATUAL dele (travada), grava o histórico
 * e fecha o lobby. Partida de treino só grava o vencedor e fecha o lobby.
 */
export async function finishMatchTx(
  db: AnyDb,
  lobbyId: string,
  /** Vencedor informado pelo servidor, usado se faltar placar de algum mapa. */
  fallbackWinner?: "A" | "B",
): Promise<Result & { winner?: "A" | "B" }> {
  const r = await finishTx(db, lobbyId, fallbackWinner);
  if (r.ok && !r.practice) {
    // Treino não dá conquista. Conquistas são calculadas do histórico já gravado; aviso é só um extra.
    await notifyNewAchievements(db, r.matchId).catch((e) =>
      console.error("[avisos] conquistas:", (e as Error).message),
    );
  }
  return r.ok ? { ok: true, winner: r.winner } : r;
}

async function finishTx(
  db: AnyDb,
  lobbyId: string,
  fallbackWinner?: "A" | "B",
): Promise<
  { ok: true; winner: "A" | "B"; matchId: string; practice?: boolean } | { ok: false; error: string }
> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    await lockRatings(tx); // mesma trava da correção de resultado
    const match = await liveMatch(tx, lobbyId);
    if (!match) return { ok: false, error: "A partida não está em jogo." };
    const maps = await tx
      .select({
        order: schema.matchMaps.order,
        scoreA: schema.matchMaps.scoreA,
        scoreB: schema.matchMaps.scoreB,
      })
      .from(schema.matchMaps)
      .where(eq(schema.matchMaps.matchId, match.id));
    const winner = seriesWinner(match.format, maps) ?? fallbackWinner ?? null;
    if (!winner)
      return { ok: false, error: "Falta placar para definir o vencedor." };

    if (match.practice) {
      // Treino: sem nota, sem histórico de nota e fora de qualquer temporada.
      await tx
        .update(schema.matches)
        .set({ winner, finishedAt: new Date(), seasonId: null })
        .where(eq(schema.matches.id, match.id));
      await tx
        .update(schema.lobbies)
        .set({ status: "finished" })
        .where(eq(schema.lobbies.id, lobbyId));
      const players = await tx
        .select({ id: schema.matchPlayers.playerId, team: schema.matchPlayers.team })
        .from(schema.matchPlayers)
        .where(eq(schema.matchPlayers.matchId, match.id));
      await notifyTx(
        tx,
        players.map((p) => ({ playerId: p.id, ...finishedText(match.id, p.team === winner) })),
      );
      return { ok: true, winner, matchId: match.id, practice: true };
    }

    const mp = schema.matchPlayers;
    const roster = await tx
      .select({ id: mp.playerId, team: mp.team })
      .from(mp)
      .where(eq(mp.matchId, match.id));
    const ids = roster.map((r) => r.id);
    // Trava as notas: duas partidas fechando juntas não perdem atualização.
    const current = await tx
      .select({
        id: schema.players.id,
        mu: schema.players.ratingMu,
        sigma: schema.players.ratingSigma,
      })
      .from(schema.players)
      .where(inArray(schema.players.id, ids))
      .for("update");
    const byId = new Map(current.map((c) => [c.id, c]));
    const teamA = roster
      .filter((r) => r.team === "A")
      .map((r) => byId.get(r.id)!);
    const teamB = roster
      .filter((r) => r.team === "B")
      .map((r) => byId.get(r.id)!);
    const next = rateMatch(teamA, teamB, winner);
    // A partida conta na temporada ativa no momento em que termina.
    const [season] = await tx
      .select({ id: schema.seasons.id })
      .from(schema.seasons)
      .where(eq(schema.seasons.isActive, true))
      .limit(1)
      .for("share"); // não deixa a temporada fechar no meio deste encerramento
    const seasonId = season?.id ?? null;

    for (const p of current) {
      const n = next.get(p.id)!;
      await tx
        .update(mp)
        .set({
          muBefore: p.mu,
          sigmaBefore: p.sigma,
          muAfter: n.mu,
          sigmaAfter: n.sigma,
        })
        .where(and(eq(mp.matchId, match.id), eq(mp.playerId, p.id)));
      await tx
        .update(schema.players)
        .set({ ratingMu: n.mu, ratingSigma: n.sigma })
        .where(eq(schema.players.id, p.id));
    }
    await tx.insert(schema.ratingHistory).values(
      current.map((p) => ({
        playerId: p.id,
        matchId: match.id,
        seasonId,
        mu: next.get(p.id)!.mu,
        sigma: next.get(p.id)!.sigma,
      })),
    );
    await tx
      .update(schema.matches)
      .set({ winner, finishedAt: new Date(), seasonId })
      .where(eq(schema.matches.id, match.id));
    await tx
      .update(schema.lobbies)
      .set({ status: "finished" })
      .where(eq(schema.lobbies.id, lobbyId));
    await notifyTx(
      tx,
      roster.map((p) => ({ playerId: p.id, ...finishedText(match.id, p.team === winner) })),
    );
    return { ok: true, winner, matchId: match.id };
  });
}
