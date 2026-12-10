/** Veto no banco: uma jogada por vez, com o lobby travado (FOR UPDATE). */
import { asc, eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { lockLobby, type AnyDb } from "./lobby-db";
import { randomInt as cryptoRandomInt } from "node:crypto";
import { applyMove, drawMaps, vetoState, type Move, type Team } from "./veto";

type Result = { ok: true; done?: boolean } | { ok: false; error: string };

export async function poolIds(tx: AnyDb): Promise<string[]> {
  const rows = await tx
    .select({ id: schema.maps.id })
    .from(schema.maps)
    .where(eq(schema.maps.inPool, true))
    .orderBy(asc(schema.maps.name));
  return rows.map((r) => r.id);
}

export async function loadVeto(tx: AnyDb, matchId: string) {
  const va = schema.vetoActions;
  return tx
    .select({
      step: va.step,
      team: va.team,
      kind: va.kind,
      mapId: va.mapId,
      side: va.side,
    })
    .from(va)
    .where(eq(va.matchId, matchId));
}

/**
 * Jogada do veto. O capitão joga pelo próprio time; organizador/admin
 * (`canOverride`) pode jogar pelo time da vez, para quando o capitão sumiu.
 */
export async function vetoMoveTx(
  db: AnyDb,
  lobbyId: string,
  actor: { id: string; canOverride: boolean },
  move: Move,
): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "veto")
      return { ok: false, error: "O veto não está aberto." };
    const [match] = await tx
      .select()
      .from(schema.matches)
      .where(eq(schema.matches.lobbyId, lobbyId))
      .limit(1);
    if (!match?.vetoStarts)
      return { ok: false, error: "Partida não encontrada." };

    const pool = await poolIds(tx);
    const state = vetoState(
      match.format,
      match.vetoStarts,
      pool,
      await loadVeto(tx, match.id),
    );
    let team: Team | null =
      match.captainA === actor.id
        ? "A"
        : match.captainB === actor.id
          ? "B"
          : null;
    if (actor.canOverride && state.next && team !== state.next.team)
      team = state.next.team;
    if (!team) return { ok: false, error: "Só os capitães fazem o veto." };

    const r = applyMove(state, team, move);
    if (!r.ok) return r;
    await tx
      .insert(schema.vetoActions)
      .values({ matchId: match.id, ...r.action, actorId: actor.id });

    const after = vetoState(
      match.format,
      match.vetoStarts,
      pool,
      await loadVeto(tx, match.id),
    );
    if (!after.done) return { ok: true };
    await tx
      .insert(schema.matchMaps)
      .values(after.maps.map((m) => ({ matchId: match.id, ...m })));
    await tx
      .update(schema.matches)
      .set({ startedAt: new Date() })
      .where(eq(schema.matches.id, match.id));
    await tx
      .update(schema.lobbies)
      .set({ status: "live" })
      .where(eq(schema.lobbies.id, lobbyId));
    return { ok: true, done: true };
  });
}

/** Recomeça o veto do zero (só enquanto ele está aberto). */
export async function resetVetoTx(db: AnyDb, lobbyId: string): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "veto")
      return { ok: false, error: "O veto não está aberto." };
    const [match] = await tx
      .select({ id: schema.matches.id })
      .from(schema.matches)
      .where(eq(schema.matches.lobbyId, lobbyId))
      .limit(1);
    if (!match) return { ok: false, error: "Partida não encontrada." };
    await tx
      .delete(schema.vetoActions)
      .where(eq(schema.vetoActions.matchId, match.id));
    return { ok: true };
  });
}

/**
 * Sorteio no lugar do veto: só antes da primeira jogada do veto.
 * Usa crypto.randomInt (sorteio justo, não dá para prever).
 */
export async function drawMapsTx(
  db: AnyDb,
  lobbyId: string,
  randomInt: (max: number) => number = cryptoRandomInt,
): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "veto")
      return { ok: false, error: "O veto não está aberto." };
    const [match] = await tx
      .select()
      .from(schema.matches)
      .where(eq(schema.matches.lobbyId, lobbyId))
      .limit(1);
    if (!match) return { ok: false, error: "Partida não encontrada." };
    if ((await loadVeto(tx, match.id)).length)
      return {
        ok: false,
        error: "O veto já começou. Recomece o veto para sortear.",
      };
    const maps = drawMaps(await poolIds(tx), match.format, randomInt);
    await tx
      .insert(schema.matchMaps)
      .values(maps.map((m) => ({ matchId: match.id, ...m })));
    await tx
      .update(schema.matches)
      .set({ startedAt: new Date() })
      .where(eq(schema.matches.id, match.id));
    await tx
      .update(schema.lobbies)
      .set({ status: "live" })
      .where(eq(schema.lobbies.id, lobbyId));
    return { ok: true, done: true };
  });
}
