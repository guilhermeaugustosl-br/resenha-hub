/**
 * Draft Room no banco: lê o draft aberto de um lobby e devolve o que quem
 * está vendo pode ver. Só leitura; as jogadas continuam em draft-db.ts.
 */
import { and, eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { toRp } from "./balance";
import { draftView } from "./draft-db";
import { buildDraftRoom, type DraftRoomPlayer, type DraftRoomView } from "./draft-room";
import type { AnyDb } from "./lobby-db";
import { canManageLobby, type Role } from "./permissions";
import { playerCards } from "./player-card-db";
import { rpLedger, type RpLedger } from "./rp";

/**
 * null quando não há Draft Room para mostrar: lobby que não existe, fora da
 * montagem dos times ou no modo Balanceado. `viewer` é a pessoa logada
 * (requirePlayer), nunca um id vindo da tela.
 */
export async function draftRoomView(
  db: AnyDb,
  lobbyId: string,
  viewer: { id: string; role: Role },
  /** Quem já calculou o RP passa aqui, para a conta não ser feita duas vezes. */
  knownLedger?: RpLedger | Promise<RpLedger>,
): Promise<DraftRoomView | null> {
  const l = schema.lobbies;
  const m = schema.matches;
  const [open] = await db
    .select({ createdBy: l.createdBy, matchId: m.id, captainA: m.captainA, captainB: m.captainB })
    .from(l)
    .innerJoin(m, eq(m.lobbyId, l.id))
    .where(and(eq(l.id, lobbyId), eq(l.status, "balancing"), eq(m.teamMode, "draft")))
    .limit(1);
  if (!open?.captainA || !open.captainB) return null;
  const captains = { A: open.captainA, B: open.captainB };
  const myTeam = captains.A === viewer.id ? "A" : captains.B === viewer.id ? "B" : null;

  const lp = schema.lobbyPlayers;
  const p = schema.players;
  const mp = schema.matchPlayers;
  const [draft, roster] = await Promise.all([
    draftView(db, open.matchId, myTeam),
    // Força: a gravada na partida para quem já está num time, a atual para
    // quem está disponível (a mesma que a escolha vai gravar).
    db
      .select({
        id: p.id,
        mu: p.ratingMu,
        sigma: p.ratingSigma,
        muBefore: mp.muBefore,
        sigmaBefore: mp.sigmaBefore,
      })
      .from(lp)
      .innerJoin(p, eq(p.id, lp.playerId))
      .leftJoin(mp, and(eq(mp.playerId, p.id), eq(mp.matchId, open.matchId)))
      .where(and(eq(lp.lobbyId, lobbyId), eq(lp.waitlist, false))),
  ]);
  // Times desfeitos entre uma leitura e outra.
  if (!draft) return null;

  const ledger = knownLedger ?? rpLedger(db);
  const [cards, { rating }] = await Promise.all([playerCards(db, roster.map((r) => r.id), ledger), ledger]);
  const players = [...cards.values()].map((c): DraftRoomPlayer => {
    const r = rating.get(c.id);
    return {
      id: c.id,
      nickname: c.nickname,
      avatarUrl: c.avatarUrl,
      isTest: c.isTest,
      rp: toRp(c.rating),
      roles: c.roles,
      played: c.played,
      wins: c.wins,
      statMatches: c.statMatches,
      kd: c.totals.kd,
      adr: c.totals.adr,
      rating: r ? { avg: r.avg, valid: r.valid, eligible: r.eligible } : null,
    };
  });

  return buildDraftRoom({
    draft,
    captains,
    players,
    skills: new Map(roster.map((r) => [r.id, { mu: r.muBefore ?? r.mu, sigma: r.sigmaBefore ?? r.sigma }])),
    viewerId: viewer.id,
    canManage: canManageLobby(viewer, open),
  });
}
