/**
 * Correção e anulação do resultado de uma partida já encerrada (só admin).
 *
 * As notas OpenSkill são uma corrente: a nota depois de uma partida é a nota
 * de antes da próxima. Por isso mudar o vencedor (ou anular) uma partida
 * antiga refaz as contas dela e de TODAS as partidas encerradas depois dela,
 * na ordem em que terminaram, partindo da nota que cada jogador tinha antes.
 *
 * Anular = a partida deixa de valer (vencedor nulo, sem variação de nota e sem
 * histórico). Todo o resto do site (ranking, stats, patentes, rivalidades,
 * conquistas, temporada ativa) só conta partidas com vencedor, então se
 * ajusta sozinho. Temporada já encerrada tem a classificação congelada:
 * ela é recalculada aqui. Partida de treino não tem nota: só placar e vencedor.
 */
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import type { AnyDb } from "./lobby-db";
import { rateMatch, seriesWinner, validScore, type MapScore } from "./result";
import { refreezeStandingsTx } from "./seasons-db";
import type { Team } from "./veto";

/**
 * Trava única para tudo que mexe na corrente de notas (encerrar partida e
 * corrigir resultado). Sem ela, uma partida que fecha durante a correção
 * poderia usar a nota antiga de alguém e ter o resultado perdido.
 */
export async function lockRatings(tx: AnyDb) {
  await tx.execute(sql`select pg_advisory_xact_lock(7302155, 1)`);
}

export type Correction =
  | { kind: "correct"; maps: MapScore[]; winner?: Team | null }
  | { kind: "void" };

export type CorrectionResult =
  | {
      ok: true;
      before: Team | null;
      after: Team | null;
      /** Partidas encerradas depois desta cujas notas foram refeitas. */
      replayed: number;
      /** Jogadores com a nota atual recalculada. */
      players: number;
    }
  | { ok: false; error: string };

type Row = {
  matchId: string;
  playerId: string;
  team: Team;
  muBefore: number;
  sigmaBefore: number;
  perfFactor: number | null;
};

export async function correctMatchTx(
  db: AnyDb,
  matchId: string,
  change: Correction,
  actorId: string | null,
  reason: string,
): Promise<CorrectionResult> {
  const why = reason.trim().replace(/\s+/g, " ");
  if (why.length < 3 || why.length > 200)
    return { ok: false, error: "Explique o motivo (de 3 a 200 caracteres)." };

  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    await lockRatings(tx);
    const m = schema.matches;
    const [row] = await tx
      .select({ match: m, status: schema.lobbies.status })
      .from(m)
      .innerJoin(schema.lobbies, eq(schema.lobbies.id, m.lobbyId))
      .where(eq(m.id, matchId))
      .for("update", { of: m });
    if (!row) return { ok: false, error: "Partida não encontrada." };
    const target = row.match;
    if (row.status !== "finished" || !target.finishedAt)
      return { ok: false, error: "Só dá para corrigir partida já encerrada." };
    const before = target.winner;
    if (change.kind === "void" && !before)
      return { ok: false, error: "Essa partida já está anulada." };

    // ----- Novo vencedor (e placar) -----
    let after: Team | null = null;
    const mm = schema.matchMaps;
    const oldMaps = await tx
      .select({ order: mm.order, scoreA: mm.scoreA, scoreB: mm.scoreB })
      .from(mm)
      .where(eq(mm.matchId, matchId));
    if (change.kind === "correct") {
      const orders = new Set(oldMaps.map((x) => x.order));
      for (const x of change.maps) {
        if (!orders.has(x.order)) return { ok: false, error: "Mapa não encontrado." };
        if ((x.scoreA === null) !== (x.scoreB === null))
          return { ok: false, error: `Mapa ${x.order}: preencha os dois lados ou nenhum.` };
        if (x.scoreA !== null && x.scoreB !== null) {
          const bad = validScore(x.scoreA, x.scoreB);
          if (bad) return { ok: false, error: `Mapa ${x.order}: ${bad}` };
        }
      }
      const merged = oldMaps.map(
        (o) => change.maps.find((x) => x.order === o.order) ?? o,
      );
      const byScore = seriesWinner(target.format, merged);
      if (byScore && change.winner && change.winner !== byScore)
        return { ok: false, error: "O vencedor escolhido não bate com o placar." };
      after = byScore ?? change.winner ?? null;
      if (!after)
        return {
          ok: false,
          error: "O placar não define o vencedor: complete o placar ou escolha o vencedor.",
        };
      const sameScore = merged.every((x) => {
        const o = oldMaps.find((y) => y.order === x.order)!;
        return o.scoreA === x.scoreA && o.scoreB === x.scoreB;
      });
      if (after === before && sameScore)
        return { ok: false, error: "Nada mudou." };
      for (const x of change.maps)
        await tx
          .update(mm)
          .set({ scoreA: x.scoreA, scoreB: x.scoreB })
          .where(and(eq(mm.matchId, matchId), eq(mm.order, x.order)));
    }

    const audit = (replayed: number) =>
      tx.insert(schema.auditLog).values({
        actorId,
        action: change.kind === "void" ? "match.voided" : "match.corrected",
        entity: "matches",
        entityId: matchId,
        data: {
          reason: why,
          winnerBefore: before,
          winnerAfter: after,
          mapsBefore: oldMaps,
          ...(change.kind === "correct" ? { mapsAfter: change.maps } : {}),
          replayed,
          ...(target.practice ? { practice: true } : {}),
        },
      });

    // Treino não entra na corrente de notas: só troca placar e vencedor.
    if (target.practice) {
      await tx.update(m).set({ winner: after }).where(eq(m.id, matchId));
      await audit(0);
      return { ok: true, before, after, replayed: 0, players: 0 };
    }

    // ----- Partidas a refazer: esta e as que terminaram depois -----
    const later = await tx
      .select({ id: m.id, winner: m.winner })
      .from(m)
      .where(
        and(
          isNotNull(m.winner),
          isNotNull(m.finishedAt),
          eq(m.practice, false),
          sql`(${m.finishedAt}, ${m.id}) > (${target.finishedAt.toISOString()}::timestamptz, ${matchId}::uuid)`,
        ),
      )
      .orderBy(asc(m.finishedAt), asc(m.id));
    const chain: { id: string; winner: Team | null }[] = [
      { id: matchId, winner: after },
      ...later.map((x) => ({ id: x.id, winner: x.winner })),
    ];
    if (!before) await refreshVoidedBeforeTx(tx, matchId, later.map((x) => x.id));
    const rating = await replayRatingsTx(tx, chain, {
      matchId,
      seasonId: target.seasonId,
      finishedAt: target.finishedAt,
    });

    await tx.update(m).set({ winner: after }).where(eq(m.id, matchId));

    // Temporada já encerrada: a classificação congelada (e o campeão) é refeita.
    if (target.seasonId) {
      const [season] = await tx
        .select({ isActive: schema.seasons.isActive })
        .from(schema.seasons)
        .where(eq(schema.seasons.id, target.seasonId))
        .for("update");
      if (season && !season.isActive) await refreezeStandingsTx(tx, target.seasonId);
    }

    await audit(later.length);
    return {
      ok: true,
      before,
      after,
      replayed: later.length,
      players: rating.size,
    };
  });
}

/**
 * Partida anulada que volta a valer: enquanto estava anulada ela ficou fora da
 * corrente, então o "antes" gravado nela pode estar velho (outra correção ou
 * mudança de nível no meio tempo). O certo é a nota que cada jogador tinha
 * naquele ponto: o "antes" da próxima partida válida dele ou, se não houver, a
 * nota atual.
 */
async function refreshVoidedBeforeTx(tx: AnyDb, matchId: string, laterIds: string[]) {
  const mp = schema.matchPlayers;
  const p = schema.players;
  const roster = await tx
    .select({ playerId: mp.playerId, mu: p.ratingMu, sigma: p.ratingSigma })
    .from(mp)
    .innerJoin(p, eq(p.id, mp.playerId))
    .where(eq(mp.matchId, matchId));
  const next = laterIds.length
    ? await tx
        .select({ matchId: mp.matchId, playerId: mp.playerId, mu: mp.muBefore, sigma: mp.sigmaBefore })
        .from(mp)
        .where(inArray(mp.matchId, laterIds))
    : [];
  const order = new Map(laterIds.map((id, i) => [id, i]));
  next.sort((a, b) => order.get(a.matchId)! - order.get(b.matchId)!);
  for (const r of roster) {
    const n = next.find((x) => x.playerId === r.playerId) ?? r;
    await tx
      .update(mp)
      .set({ muBefore: n.mu, sigmaBefore: n.sigma })
      .where(and(eq(mp.matchId, matchId), eq(mp.playerId, r.playerId)));
  }
}

/**
 * Refaz as notas de uma corrente de partidas encerradas, na ordem dada. Cada
 * jogador parte do "antes" gravado na primeira partida da corrente em que
 * jogou; partida sem vencedor (anulada) perde a variação e o histórico. No fim
 * grava a nota atual de cada jogador envolvido. Quem chama já tem lockRatings.
 *
 * `missing` diz a temporada e a data do histórico a criar se faltar linha de
 * rating_history (partida anulada que voltou a valer).
 */
export async function replayRatingsTx(
  tx: AnyDb,
  chain: { id: string; winner: Team | null }[],
  missing: { matchId: string; seasonId: string | null; finishedAt: Date },
): Promise<Map<string, { mu: number; sigma: number }>> {
  const mp = schema.matchPlayers;
  const rows: Row[] = await tx
    .select({
      matchId: mp.matchId,
      playerId: mp.playerId,
      team: mp.team,
      muBefore: mp.muBefore,
      sigmaBefore: mp.sigmaBefore,
      perfFactor: mp.perfFactor,
    })
    .from(mp)
    .where(inArray(mp.matchId, chain.map((c) => c.id)));
  const byMatch = new Map<string, Row[]>();
  for (const r of rows) byMatch.set(r.matchId, [...(byMatch.get(r.matchId) ?? []), r]);

  // Nota de partida: o "antes" da primeira partida da corrente em que cada um jogou.
  const rating = new Map<string, { mu: number; sigma: number }>();
  for (const c of chain)
    for (const r of byMatch.get(c.id) ?? [])
      if (!rating.has(r.playerId))
        rating.set(r.playerId, { mu: r.muBefore, sigma: r.sigmaBefore });
  const ids = [...rating.keys()];
  if (ids.length)
    await tx
      .select({ id: schema.players.id })
      .from(schema.players)
      .where(inArray(schema.players.id, ids))
      .for("update");

  const rh = schema.ratingHistory;
  for (const c of chain) {
    const roster = byMatch.get(c.id) ?? [];
    if (!c.winner) {
      // Só a própria partida pode estar aqui sem vencedor: anulada.
      await tx
        .update(mp)
        .set({ muAfter: null, sigmaAfter: null })
        .where(eq(mp.matchId, c.id));
      await tx.delete(rh).where(eq(rh.matchId, c.id));
      continue;
    }
    const skill = (team: Team) =>
      roster
        .filter((r) => r.team === team)
        .map((r) => ({ id: r.playerId, ...rating.get(r.playerId)! }));
    const next = rateMatch(
      skill("A"),
      skill("B"),
      c.winner,
      new Map(roster.map((r) => [r.playerId, r.perfFactor])),
    );
    const existing = new Set(
      (
        await tx
          .select({ playerId: rh.playerId })
          .from(rh)
          .where(eq(rh.matchId, c.id))
      ).map((x) => x.playerId),
    );
    for (const r of roster) {
      const old = rating.get(r.playerId)!;
      const n = next.get(r.playerId)!;
      await tx
        .update(mp)
        .set({
          muBefore: old.mu,
          sigmaBefore: old.sigma,
          muAfter: n.mu,
          sigmaAfter: n.sigma,
        })
        .where(and(eq(mp.matchId, c.id), eq(mp.playerId, r.playerId)));
      if (existing.has(r.playerId))
        await tx
          .update(rh)
          .set({ mu: n.mu, sigma: n.sigma })
          .where(and(eq(rh.matchId, c.id), eq(rh.playerId, r.playerId)));
      else
        await tx.insert(rh).values({
          playerId: r.playerId,
          matchId: c.id,
          seasonId: c.id === missing.matchId ? missing.seasonId : null,
          mu: n.mu,
          sigma: n.sigma,
          createdAt: c.id === missing.matchId ? missing.finishedAt : undefined,
        });
      rating.set(r.playerId, n);
    }
  }
  for (const [id, v] of rating)
    await tx
      .update(schema.players)
      .set({ ratingMu: v.mu, ratingSigma: v.sigma })
      .where(eq(schema.players.id, id));

  return rating;
}
