/** Operações de admin: nível inicial, papel, editar/excluir jogador e jogadores de teste. */
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { auditTx, setAuditActorTx } from "./audit";
import { lockRatings, replayRatingsTx } from "./correction-db";
import { levelToRating } from "./levels";
import { canChangeRole, canManageUser, type Role } from "./permissions";
import { addToLobby, lockLobby, syncCheckinTx, type AnyDb } from "./lobby-db";
import { rosterIsEditable } from "./lobby";
import { refreezeStandingsTx } from "./seasons-db";

type Result = { ok: true; count?: number } | { ok: false; error: string };

/**
 * Define o nível inicial. Antes da primeira partida só troca o rating. Se o
 * jogador já jogou, o nível vira o rating de antes da primeira partida dele e
 * as notas dessa partida e de todas as encerradas depois são refeitas (mesma
 * corrente da correção de resultado). Serve para consertar quem entrou com o
 * padrão errado (RH-BL-4). `count` = partidas refeitas.
 */
export async function setLevelTx(
  db: AnyDb,
  playerId: string,
  level: number,
): Promise<Result> {
  let rating: { mu: number; sigma: number };
  try {
    rating = levelToRating(level);
  } catch {
    return { ok: false, error: "Nível vai de 1 a 10." };
  }
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    await lockRatings(tx);
    const [p] = await tx
      .select({ id: schema.players.id })
      .from(schema.players)
      .where(eq(schema.players.id, playerId))
      .for("update");
    if (!p) return { ok: false, error: "Jogador não encontrado." };

    const m = schema.matches;
    const mp = schema.matchPlayers;
    // Partida em andamento guardou o rating de antes: mudar agora se perderia.
    const [playing] = await tx
      .select({ id: m.id })
      .from(mp)
      .innerJoin(m, eq(m.id, mp.matchId))
      .innerJoin(schema.lobbies, eq(schema.lobbies.id, m.lobbyId))
      .where(
        and(
          eq(mp.playerId, playerId),
          isNull(m.finishedAt),
          sql`${schema.lobbies.status} <> 'cancelled'`,
        ),
      )
      .limit(1);
    if (playing)
      return { ok: false, error: "Jogador está numa partida em andamento." };

    const [first] = await tx
      .select({ id: m.id, finishedAt: m.finishedAt, seasonId: m.seasonId })
      .from(mp)
      .innerJoin(m, eq(m.id, mp.matchId))
      .where(
        and(
          eq(mp.playerId, playerId),
          isNotNull(m.winner),
          isNotNull(m.finishedAt),
          eq(m.practice, false),
        ),
      )
      .orderBy(asc(m.finishedAt), asc(m.id))
      .limit(1);
    if (!first) {
      await tx
        .update(schema.players)
        .set({ ratingMu: rating.mu, ratingSigma: rating.sigma })
        .where(eq(schema.players.id, playerId));
      return { ok: true, count: 0 };
    }

    await tx
      .update(mp)
      .set({ muBefore: rating.mu, sigmaBefore: rating.sigma })
      .where(and(eq(mp.matchId, first.id), eq(mp.playerId, playerId)));
    const chain = await tx
      .select({ id: m.id, winner: m.winner, seasonId: m.seasonId })
      .from(m)
      .where(
        and(
          isNotNull(m.winner),
          isNotNull(m.finishedAt),
          eq(m.practice, false),
          sql`(${m.finishedAt}, ${m.id}) >= (${first.finishedAt!.toISOString()}::timestamptz, ${first.id}::uuid)`,
        ),
      )
      .orderBy(asc(m.finishedAt), asc(m.id));
    await replayRatingsTx(tx, chain, {
      matchId: first.id,
      seasonId: first.seasonId,
      finishedAt: first.finishedAt!,
    });
    // Temporada já encerrada tem a classificação congelada: refaz.
    await refreezeClosedTx(tx, chain.map((c) => c.seasonId));
    return { ok: true, count: chain.length };
  });
}

/** Refaz a classificação congelada das temporadas já encerradas da lista. */
async function refreezeClosedTx(tx: AnyDb, seasonIds: (string | null)[]) {
  const ids = [...new Set(seasonIds.filter((x): x is string => !!x))];
  if (!ids.length) return;
  const closed = await tx
    .select({ id: schema.seasons.id })
    .from(schema.seasons)
    .where(and(inArray(schema.seasons.id, ids), eq(schema.seasons.isActive, false)))
    .for("update");
  for (const c of closed) await refreezeStandingsTx(tx, c.id);
}

/**
 * Depois de apagar partidas: cada jogador de `restore` volta ao rating de
 * antes da primeira partida apagada dele (`at` = quando ela terminou) e as
 * partidas que continuam valendo dali em diante são refeitas em cima disso.
 * Sem refazer, quem jogou de verdade depois perderia o que ganhou. Devolve as
 * temporadas das partidas refeitas.
 */
async function replayWithoutTx(
  tx: AnyDb,
  restore: Map<string, { mu: number; sigma: number; at: Date }>,
): Promise<(string | null)[]> {
  if (!restore.size) return [];
  const m = schema.matches;
  const mp = schema.matchPlayers;
  for (const [id, v] of restore)
    await tx
      .update(schema.players)
      .set({ ratingMu: v.mu, ratingSigma: v.sigma })
      .where(eq(schema.players.id, id));
  const from = new Date(Math.min(...[...restore.values()].map((v) => v.at.getTime())));
  const chain = await tx
    .select({ id: m.id, winner: m.winner, seasonId: m.seasonId, finishedAt: m.finishedAt })
    .from(m)
    .where(
      and(
        isNotNull(m.winner),
        isNotNull(m.finishedAt),
        eq(m.practice, false),
        sql`${m.finishedAt} >= ${from.toISOString()}::timestamptz`,
      ),
    )
    .orderBy(asc(m.finishedAt), asc(m.id));
  if (!chain.length) return [];
  const rows = await tx
    .select({ matchId: mp.matchId, playerId: mp.playerId })
    .from(mp)
    .where(inArray(mp.matchId, chain.map((c) => c.id)));
  for (const [playerId, v] of restore) {
    // A corrente parte do "antes" da primeira partida de cada um. Só acerta se
    // ela veio depois da apagada; se veio antes, o "antes" dela já está certo.
    const first = chain.find((c) => rows.some((r) => r.matchId === c.id && r.playerId === playerId));
    if (first && first.finishedAt! >= v.at)
      await tx
        .update(mp)
        .set({ muBefore: v.mu, sigmaBefore: v.sigma })
        .where(and(eq(mp.matchId, first.id), eq(mp.playerId, playerId)));
  }
  await replayRatingsTx(tx, chain, {
    matchId: chain[0].id,
    seasonId: chain[0].seasonId,
    finishedAt: chain[0].finishedAt!,
  });
  return chain.map((c) => c.seasonId);
}

/** Lê e trava quem age e quem é alterado, para checar a hierarquia na transação. */
async function lockPair(tx: AnyDb, actorId: string, playerId: string) {
  const rows = await tx
    .select({
      id: schema.players.id,
      role: schema.players.role,
      status: schema.players.status,
      nickname: schema.players.nickname,
      userId: schema.players.userId,
      steamId64: schema.players.steamId64,
    })
    .from(schema.players)
    .where(inArray(schema.players.id, [actorId, playerId]))
    .for("update");
  const actor = rows.find((r) => r.id === actorId && r.status === "active");
  const target = rows.find((r) => r.id === playerId && r.status !== "deleted");
  return { actor, target };
}

/**
 * Muda o papel de alguém respeitando a hierarquia (permissions.ts): admin
 * alterna jogador ⇄ organizador; superadmin também promove e rebaixa admin.
 * Ninguém muda o próprio papel nem mexe em superadmin pelo site.
 */
export async function setRoleTx(
  db: AnyDb,
  actorId: string,
  playerId: string,
  role: Role,
): Promise<Result> {
  if (actorId === playerId)
    return { ok: false, error: "Você não muda o próprio papel." };
  // O registro no audit_log sai do gatilho do banco (migração 0020), na mesma
  // transação; aqui só dizemos a ele quem está agindo.
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const { actor, target } = await lockPair(tx, actorId, playerId);
    if (!actor || !target) return { ok: false, error: "Jogador não encontrado." };
    if (!canChangeRole(actor, target, role))
      return { ok: false, error: "Você não tem permissão para dar esse papel." };
    if (target.role === role) return { ok: true };
    await setAuditActorTx(tx, actorId);
    await tx.update(schema.players).set({ role }).where(eq(schema.players.id, playerId));
    return { ok: true };
  });
}

/** Admin corrige apelido e SteamID64 de quem está abaixo dele. */
export async function updatePlayerTx(
  db: AnyDb,
  actorId: string,
  playerId: string,
  data: { nickname: string; steamId64: string | null },
): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const { actor, target } = await lockPair(tx, actorId, playerId);
    if (!actor || !target) return { ok: false, error: "Jogador não encontrado." };
    if (!canManageUser(actor, target))
      return { ok: false, error: "Você não pode editar este jogador." };
    const changed: Record<string, { from: string | null; to: string | null }> = {};
    if (target.nickname !== data.nickname)
      changed.nickname = { from: target.nickname, to: data.nickname };
    if (target.steamId64 !== data.steamId64)
      changed.steamId64 = { from: target.steamId64, to: data.steamId64 };
    if (!Object.keys(changed).length) return { ok: true };
    const [dup] = await tx
      .select({ id: schema.players.id })
      .from(schema.players)
      .where(
        and(
          sql`${schema.players.id} <> ${playerId}`,
          sql`(lower(${schema.players.nickname}) = lower(${data.nickname})${
            data.steamId64 ? sql` or ${schema.players.steamId64} = ${data.steamId64}` : sql``
          })`,
        ),
      )
      .limit(1);
    if (dup) return { ok: false, error: "Esse nick ou SteamID64 já é de outro jogador." };
    await tx
      .update(schema.players)
      .set({ nickname: data.nickname, steamId64: data.steamId64 })
      .where(eq(schema.players.id, playerId));
    await auditTx(tx, {
      actorId,
      action: "player.edited",
      entity: "players",
      entityId: playerId,
      data: changed,
    });
    return { ok: true };
  });
}

/** Lobbies em que o jogador ainda está com o jogo por acontecer. */
const ACTIVE_LOBBY = ["open", "full", "balancing", "veto", "live"] as const;

async function inActiveLobby(tx: AnyDb, playerId: string): Promise<boolean> {
  const [busy] = await tx
    .select({ id: schema.lobbies.id })
    .from(schema.lobbyPlayers)
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.lobbyPlayers.lobbyId))
    .where(
      and(
        eq(schema.lobbyPlayers.playerId, playerId),
        inArray(schema.lobbies.status, [...ACTIVE_LOBBY]),
      ),
    )
    .limit(1);
  return !!busy;
}

/**
 * Exclui um jogador: a conta deixa de entrar (status "deleted") e o histórico
 * de partidas, ranking antigo e auditoria continuam, com o apelido. Quem está
 * num lobby em andamento precisa sair antes. Devolve o userId para a ação
 * apagar também o login no Supabase Auth (fora da transação).
 */
export async function deletePlayerTx(
  db: AnyDb,
  actorId: string,
  playerId: string,
): Promise<{ ok: true; userId: string | null } | { ok: false; error: string }> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const { actor, target } = await lockPair(tx, actorId, playerId);
    if (!actor || !target) return { ok: false as const, error: "Jogador não encontrado." };
    if (!canManageUser(actor, target))
      return { ok: false as const, error: "Você não pode excluir este jogador." };
    if (await inActiveLobby(tx, playerId))
      return {
        ok: false as const,
        error: "Está num lobby em andamento. Tire do lobby antes de excluir.",
      };
    await tx
      .update(schema.players)
      .set({ status: "deleted" })
      .where(eq(schema.players.id, playerId));
    await auditTx(tx, {
      actorId,
      action: "player.deleted",
      entity: "players",
      entityId: playerId,
      data: { nickname: target.nickname, role: target.role },
    });
    return { ok: true as const, userId: target.userId };
  });
}

/**
 * O próprio jogador exclui a conta (Meu perfil). Além de não entrar mais, o
 * cadastro é limpo: SteamID64, foto, funções, votos da agenda e avisos somem.
 * Ficam o apelido e o que é das partidas (placar, stats, notas), porque fazem
 * parte do resultado dos outros. Devolve o userId e a foto para a ação apagar
 * o login e o arquivo (fora da transação).
 */
export async function deleteOwnAccountTx(
  db: AnyDb,
  playerId: string,
): Promise<
  { ok: true; userId: string | null; avatarUrl: string | null } | { ok: false; error: string }
> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const p = schema.players;
    const [me] = await tx
      .select({ role: p.role, status: p.status, nickname: p.nickname, userId: p.userId, avatarUrl: p.avatarUrl })
      .from(p)
      .where(eq(p.id, playerId))
      .for("update");
    if (!me || me.status === "deleted") return { ok: false as const, error: "Conta não encontrada." };
    // Superadmin só nasce no banco: se sair pelo site, ninguém mais gerencia os admins.
    if (me.role === "superadmin")
      return { ok: false as const, error: "A conta de superadmin não pode ser excluída pelo site." };
    if (await inActiveLobby(tx, playerId))
      return {
        ok: false as const,
        error: "Você está num lobby em andamento. Saia dele ou espere a partida acabar para excluir a conta.",
      };
    const [own] = await tx
      .select({ id: schema.lobbies.id })
      .from(schema.lobbies)
      .where(
        and(
          eq(schema.lobbies.createdBy, playerId),
          inArray(schema.lobbies.status, [...ACTIVE_LOBBY]),
        ),
      )
      .limit(1);
    if (own)
      return {
        ok: false as const,
        error: "Você abriu um lobby que ainda está em andamento. Encerre ou cancele antes de excluir a conta.",
      };
    await tx
      .update(p)
      .set({ status: "deleted", steamId64: null, avatarUrl: null, csRoleMain: null, csRoleAlt: null })
      .where(eq(p.id, playerId));
    await tx.delete(schema.availabilityVotes).where(eq(schema.availabilityVotes.playerId, playerId));
    await tx.delete(schema.notifications).where(eq(schema.notifications.playerId, playerId));
    await tx.delete(schema.teamspeakLinks).where(eq(schema.teamspeakLinks.playerId, playerId));
    // O pedido de acesso guarda o e-mail: sai junto.
    await tx.delete(schema.accessRequests).where(
      inArray(
        schema.accessRequests.inviteId,
        tx.select({ id: schema.invites.id }).from(schema.invites).where(eq(schema.invites.usedBy, playerId)),
      ),
    );
    await auditTx(tx, {
      actorId: playerId,
      action: "player.self_deleted",
      entity: "players",
      entityId: playerId,
      data: { nickname: me.nickname, role: me.role },
    });
    return { ok: true as const, userId: me.userId, avatarUrl: me.avatarUrl };
  });
}

/** Completa as vagas do lobby com jogadores de teste (reaproveita os que já existem). */
export async function fillWithTestPlayersTx(
  db: AnyDb,
  lobbyId: string,
  randomInt: (max: number) => number = (m) => Math.floor(Math.random() * m),
): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const lobby = await lockLobby(tx, lobbyId);
    if (!lobby || !rosterIsEditable(lobby.status))
      return { ok: false, error: "Lobby fechado." };
    const lp = schema.lobbyPlayers;
    const inLobby = await tx
      .select({ id: lp.playerId, waitlist: lp.waitlist })
      .from(lp)
      .where(eq(lp.lobbyId, lobbyId));
    const need = lobby.maxPlayers - inLobby.filter((r) => !r.waitlist).length;
    if (need <= 0) return { ok: true, count: 0 };

    const taken = new Set(inLobby.map((r) => r.id));
    const existing = await tx
      .select({ id: schema.players.id, nickname: schema.players.nickname })
      .from(schema.players)
      .where(eq(schema.players.isTest, true))
      .orderBy(asc(schema.players.nickname));
    const pick = existing
      .filter((p) => !taken.has(p.id))
      .slice(0, need)
      .map((p) => p.id);
    // Cria os que faltam: teste01, teste02... com níveis variados.
    let n = existing.length;
    while (pick.length < need) {
      n++;
      const { mu, sigma } = levelToRating(1 + randomInt(10));
      const [p] = await tx
        .insert(schema.players)
        .values({
          nickname: `teste${String(n).padStart(2, "0")}`,
          isTest: true,
          ratingMu: mu,
          ratingSigma: sigma,
        })
        .returning({ id: schema.players.id });
      pick.push(p.id);
    }
    let current = lobby;
    for (const id of pick) {
      await addToLobby(tx, current, id);
      current = (await lockLobby(tx, lobbyId))!;
    }
    await syncCheckinTx(tx, lobbyId);
    return { ok: true, count: pick.length };
  });
}

/**
 * Apaga tudo o que envolveu jogadores de teste: partidas, lobbies e os
 * próprios jogadores. A nota dos jogadores reais volta ao valor de antes da
 * primeira partida de teste de cada um.
 */
export async function purgeTestDataTx(db: AnyDb): Promise<Result> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    await lockRatings(tx);
    const testIds = (
      await tx
        .select({ id: schema.players.id })
        .from(schema.players)
        .where(eq(schema.players.isTest, true))
    ).map((r) => r.id);
    if (!testIds.length) return { ok: true, count: 0 };

    const lobbyIds = [
      ...new Set(
        (
          await tx
            .select({ id: schema.lobbyPlayers.lobbyId })
            .from(schema.lobbyPlayers)
            .where(inArray(schema.lobbyPlayers.playerId, testIds))
        ).map((r) => r.id),
      ),
    ];
    const mp = schema.matchPlayers;
    const matchIds = [
      ...new Set(
        (
          await tx
            .select({ id: mp.matchId })
            .from(mp)
            .where(inArray(mp.playerId, testIds))
        ).map((r) => r.id),
      ),
      ...(lobbyIds.length
        ? (
            await tx
              .select({ id: schema.matches.id })
              .from(schema.matches)
              .where(inArray(schema.matches.lobbyId, lobbyIds))
          ).map((r) => r.id)
        : []),
    ];
    const uniqueMatches = [...new Set(matchIds)];

    if (uniqueMatches.length) {
      // Nota de antes da primeira partida de teste encerrada, para cada jogador real.
      const rows = await tx
        .select({
          playerId: mp.playerId,
          mu: mp.muBefore,
          sigma: mp.sigmaBefore,
          at: schema.matches.finishedAt,
        })
        .from(mp)
        .innerJoin(schema.matches, eq(schema.matches.id, mp.matchId))
        .innerJoin(schema.players, eq(schema.players.id, mp.playerId))
        .where(
          and(
            inArray(mp.matchId, uniqueMatches),
            eq(schema.players.isTest, false),
            isNotNull(mp.muAfter),
          ),
        )
        .orderBy(asc(schema.matches.finishedAt));
      const restore = new Map<string, { mu: number; sigma: number; at: Date }>();
      for (const r of rows)
        if (r.at && !restore.has(r.playerId))
          restore.set(r.playerId, { mu: r.mu, sigma: r.sigma, at: r.at });
      const m = schema.matches;
      const seasonIds = (
        await tx.select({ id: m.seasonId }).from(m).where(inArray(m.id, uniqueMatches))
      ).map((x) => x.id);
      await tx.delete(m).where(inArray(m.id, uniqueMatches));
      seasonIds.push(...(await replayWithoutTx(tx, restore)));
      await refreezeClosedTx(tx, seasonIds);
    }
    if (lobbyIds.length)
      await tx
        .delete(schema.lobbies)
        .where(inArray(schema.lobbies.id, lobbyIds));
    await tx
      .delete(schema.lobbyPlayers)
      .where(inArray(schema.lobbyPlayers.playerId, testIds));
    await tx.delete(schema.players).where(inArray(schema.players.id, testIds));
    return { ok: true, count: testIds.length };
  });
}
