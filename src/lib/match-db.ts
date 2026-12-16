/**
 * Etapa 3: montar os times. Tudo roda numa transação com o lobby travado
 * (FOR UPDATE), então dois organizadores clicando ao mesmo tempo não se atropelam.
 */
import { and, eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { balanceTeams, strongest, winChance, type Skill } from "./balance";
import { checkinComplete, lockLobby, syncCheckinTx, type AnyDb } from "./lobby-db";
import { teamsReadyText } from "./notifications";
import { notifyTx } from "./notifications-db";

type Result = { ok: true } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const OK: Result = { ok: true };
type Random = () => number;
export type TeamMode = "balanced" | "draft";
const DRAFT_LOCKED = "No draft os times são dos capitães. Para mudar, desfaça os times e monte de novo.";

async function confirmedSkills(tx: AnyDb, lobbyId: string): Promise<Skill[]> {
  const lp = schema.lobbyPlayers;
  const p = schema.players;
  const rows = await tx
    .select({ id: p.id, mu: p.ratingMu, sigma: p.ratingSigma })
    .from(lp)
    .innerJoin(p, eq(p.id, lp.playerId))
    .where(and(eq(lp.lobbyId, lobbyId), eq(lp.waitlist, false)));
  return rows;
}

async function matchOf(tx: AnyDb, lobbyId: string) {
  const [m] = await tx
    .select()
    .from(schema.matches)
    .where(eq(schema.matches.lobbyId, lobbyId))
    .limit(1);
  return m ?? null;
}

async function teamSkills(tx: AnyDb, matchId: string) {
  const mp = schema.matchPlayers;
  const rows = await tx
    .select({
      id: mp.playerId,
      team: mp.team,
      mu: mp.muBefore,
      sigma: mp.sigmaBefore,
    })
    .from(mp)
    .where(eq(mp.matchId, matchId));
  return {
    a: rows.filter((r) => r.team === "A"),
    b: rows.filter((r) => r.team === "B"),
  };
}

async function writeTeams(
  tx: AnyDb,
  matchId: string,
  skills: Skill[],
  teamA: string[],
  winA: number,
  random: Random,
  captains?: readonly [string, string],
) {
  const map = new Map(skills.map((s) => [s.id, s]));
  const inA = new Set(teamA);
  const teamB = skills.map((s) => s.id).filter((id) => !inA.has(id));
  // Capitães escolhidos pelo dono do lobby ficam um em cada time.
  const capA = captains?.find((c) => inA.has(c));
  const capB = captains?.find((c) => !inA.has(c));
  await tx
    .delete(schema.matchPlayers)
    .where(eq(schema.matchPlayers.matchId, matchId));
  await tx
    .insert(schema.matchPlayers)
    .values(
      skills.map((s) => ({
        matchId,
        playerId: s.id,
        team: inA.has(s.id) ? ("A" as const) : ("B" as const),
        muBefore: s.mu,
        sigmaBefore: s.sigma,
      })),
    );
  await tx
    .update(schema.matches)
    .set({
      predictedWinA: winA,
      captainA: capA ?? strongest(teamA, map),
      captainB: capB ?? strongest(teamB, map),
      vetoStarts: random() < 0.5 ? "A" : "B",
    })
    .where(eq(schema.matches.id, matchId));
}

/**
 * "Montar times": lobby lotado vira partida com dois times equilibrados.
 * `captains`: os dois capitães escolhidos pelo dono do lobby (pedido do Gui,
 * 14/12). Eles caem em times opostos e só eles fazem o veto. Sem eles (só
 * nos testes antigos), o capitão sugerido é o de maior rating de cada time.
 */
export async function startBalancingTx(
  db: AnyDb,
  lobbyId: string,
  random: Random = Math.random,
  now = new Date(),
  captains?: readonly [string, string],
  mode: TeamMode = "balanced",
): Promise<Result & { matchId?: string }> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (!lobby) return fail("Lobby não encontrado.");
    if (lobby.status !== "full")
      return fail("O lobby precisa estar lotado para montar os times.");
    await syncCheckinTx(tx, lobbyId, now);
    if (!(await checkinComplete(tx, lobbyId)))
      return fail("Falta gente confirmar presença no check-in.");
    const skills = await confirmedSkills(tx, lobbyId);
    if (skills.length !== lobby.maxPlayers || skills.length % 2 !== 0)
      return fail("Número de jogadores confirmados não fecha os times.");
    if (await matchOf(tx, lobbyId)) return fail("Este lobby já tem partida.");
    if (captains) {
      if (captains[0] === captains[1])
        return fail("Escolha dois capitães diferentes.");
      if (!captains.every((c) => skills.some((s) => s.id === c)))
        return fail("Os capitães precisam estar entre os confirmados do lobby.");
    }

    if (mode === "draft" && !captains)
      return fail("O draft precisa dos 2 capitães.");
    const [match] = await tx
      .insert(schema.matches)
      .values({
        lobbyId,
        seasonId: lobby.practice ? null : lobby.seasonId,
        format: lobby.format,
        practice: lobby.practice,
        teamMode: mode,
      })
      .returning({ id: schema.matches.id });
    if (mode === "draft" && captains) {
      // Draft: só os capitães nos times; o resto entra pelas escolhas deles.
      const bySkill = new Map(skills.map((s) => [s.id, s]));
      await tx.insert(schema.matchPlayers).values(
        captains.map((c, i) => ({
          matchId: match.id,
          playerId: c,
          team: i === 0 ? ("A" as const) : ("B" as const),
          muBefore: bySkill.get(c)!.mu,
          sigmaBefore: bySkill.get(c)!.sigma,
        })),
      );
      await tx
        .update(schema.matches)
        .set({ captainA: captains[0], captainB: captains[1], vetoStarts: random() < 0.5 ? "A" : "B" })
        .where(eq(schema.matches.id, match.id));
      // Quem fica com "par" é sorteado aqui, no servidor.
      await tx.insert(schema.matchDrafts).values({ matchId: match.id, evenTeam: random() < 0.5 ? "A" : "B" });
    } else {
      const split = balanceTeams(skills, { random, apart: captains });
      await writeTeams(tx, match.id, skills, split.teamA, split.winA, random, captains);
    }
    await tx
      .update(schema.lobbies)
      .set({ status: "balancing" })
      .where(eq(schema.lobbies.id, lobbyId));
    return { ok: true as const, matchId: match.id };
  });
}

/** "Sortear de novo": outra divisão quase tão equilibrada quanto a melhor. */
export async function reshuffleTx(
  db: AnyDb,
  lobbyId: string,
  random: Random = Math.random,
): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "balancing")
      return fail("Os times não estão em montagem.");
    const match = await matchOf(tx, lobbyId);
    if (!match) return fail("Partida não encontrada.");
    if (match.teamMode === "draft") return fail(DRAFT_LOCKED);
    // Usa a nota guardada na partida, a mesma que vale para o resultado.
    const { a, b } = await teamSkills(tx, match.id);
    const skills = [...a, ...b].map(({ id, mu, sigma }) => ({ id, mu, sigma }));
    // Os capitães continuam os mesmos e em times opostos.
    const captains =
      match.captainA && match.captainB
        ? ([match.captainA, match.captainB] as const)
        : undefined;
    const split = balanceTeams(skills, { random, apart: captains });
    await writeTeams(tx, match.id, skills, split.teamA, split.winA, random, captains);
    return OK;
  });
}

/** Troca um jogador do time A com um do time B (capitães não trocam de time). */
export async function swapPlayersTx(
  db: AnyDb,
  lobbyId: string,
  fromA: string,
  fromB: string,
): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "balancing")
      return fail("Os times não estão em montagem.");
    const match = await matchOf(tx, lobbyId);
    if (!match) return fail("Partida não encontrada.");
    if (match.teamMode === "draft") return fail(DRAFT_LOCKED);
    const { a, b } = await teamSkills(tx, match.id);
    const pa = a.find((x) => x.id === fromA);
    const pb = b.find((x) => x.id === fromB);
    if (!pa || !pb) return fail("Escolha um jogador de cada time.");
    // Capitão não muda de time: os dois nunca caem juntos.
    if (fromA === match.captainA || fromB === match.captainB)
      return fail("Capitão não troca de time. Para mudar o capitão, use o botão \"capitão\" no time dele.");

    const mp = schema.matchPlayers;
    await tx
      .update(mp)
      .set({ team: "B" })
      .where(and(eq(mp.matchId, match.id), eq(mp.playerId, fromA)));
    await tx
      .update(mp)
      .set({ team: "A" })
      .where(and(eq(mp.matchId, match.id), eq(mp.playerId, fromB)));
    const newA = [...a.filter((x) => x.id !== fromA), pb];
    const newB = [...b.filter((x) => x.id !== fromB), pa];
    await tx
      .update(schema.matches)
      .set({
        predictedWinA: winChance(newA, newB),
      })
      .where(eq(schema.matches.id, match.id));
    return OK;
  });
}

/** Define o capitão do time do jogador escolhido. */
export async function setCaptainTx(
  db: AnyDb,
  lobbyId: string,
  playerId: string,
): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "balancing")
      return fail("Os times não estão em montagem.");
    const match = await matchOf(tx, lobbyId);
    if (!match) return fail("Partida não encontrada.");
    if (match.teamMode === "draft") return fail(DRAFT_LOCKED);
    const { a, b } = await teamSkills(tx, match.id);
    const patch = a.some((x) => x.id === playerId)
      ? { captainA: playerId }
      : b.some((x) => x.id === playerId)
        ? { captainB: playerId }
        : null;
    if (!patch) return fail("Jogador não está na partida.");
    await tx
      .update(schema.matches)
      .set(patch)
      .where(eq(schema.matches.id, match.id));
    return OK;
  });
}

/** "Confirmar times": fecha a montagem e libera o veto de mapas. */
export async function confirmTeamsTx(
  db: AnyDb,
  lobbyId: string,
  now = new Date(),
): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "balancing")
      return fail("Os times não estão em montagem.");
    const match = await matchOf(tx, lobbyId);
    if (!match?.captainA || !match.captainB)
      return fail("Defina os dois capitães.");
    if (match.teamMode === "draft") {
      const [d] = await tx
        .select({ phase: schema.matchDrafts.phase })
        .from(schema.matchDrafts)
        .where(eq(schema.matchDrafts.matchId, match.id));
      if (d?.phase !== "done") return fail("O draft ainda não terminou.");
    }
    await tx
      .update(schema.lobbies)
      .set({ status: "veto" })
      .where(eq(schema.lobbies.id, lobbyId));
    // Começa a contar a 1ª vez do veto (timer por jogada).
    await tx
      .update(schema.matches)
      .set({ vetoTurnStartedAt: now })
      .where(eq(schema.matches.id, match.id));
    const roster = await tx
      .select({ id: schema.matchPlayers.playerId })
      .from(schema.matchPlayers)
      .where(eq(schema.matchPlayers.matchId, match.id));
    const captains = [match.captainA, match.captainB];
    await notifyTx(
      tx,
      roster.map((p) => ({ playerId: p.id, ...teamsReadyText(lobbyId, captains.includes(p.id)) })),
    );
    return OK;
  });
}

/** "Desfazer times": apaga a partida e volta o lobby para lotado (lista editável de novo). */
export async function undoBalancingTx(
  db: AnyDb,
  lobbyId: string,
): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (lobby?.status !== "balancing")
      return fail("Só dá para desfazer durante a montagem.");
    await tx.delete(schema.matches).where(eq(schema.matches.lobbyId, lobbyId));
    await tx
      .update(schema.lobbies)
      .set({ status: "full" })
      .where(eq(schema.lobbies.id, lobbyId));
    return OK;
  });
}
