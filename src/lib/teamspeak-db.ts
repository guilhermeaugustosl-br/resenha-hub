/**
 * TeamSpeak no banco: ligar a identidade do TS ao jogador e separar os times
 * nos canais. As funções recebem o `ts` (TsCall) para testar sem servidor.
 * Nenhuma chamada ao TS acontece dentro de transação.
 */
import { randomInt } from "node:crypto";
import { and, eq, gt, inArray, isNotNull, ne, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { decryptSecret, encryptSecret, lookupHash, sameToken } from "./crypto";
import { isUniqueViolation } from "./db-errors";
import type { AnyDb } from "./lobby-db";
import {
  moveClients,
  nameChannels,
  onlineClients,
  sendCode,
  teamChannels,
  type TsCall,
  type TsClient,
  type TsConfig,
  type TsServer,
} from "./teamspeak";

const L = schema.teamspeakLinks;
const S = schema.teamspeakServer;
export const CODE_TTL_MS = 10 * 60_000;
export const RESEND_MS = 45_000;
const MAX_ATTEMPTS = 5;

type Result = { ok: true } | { ok: false; error: string };
const fail = (error: string) => ({ ok: false as const, error });
const codeHash = (playerId: string, code: string) => lookupHash(`ts-link:${playerId}:${code}`);

/** Endereço para a galera entrar. Nulo enquanto nenhum TS foi ligado ao site. */
export async function tsServer(db: AnyDb): Promise<TsServer | null> {
  const [row] = await db.select({ host: S.host, voicePort: S.voicePort }).from(S).limit(1);
  return row ?? null;
}

/** Acesso completo, só para o servidor falar com o TS. */
export async function tsConfig(db: AnyDb): Promise<TsConfig | null> {
  const [row] = await db.select().from(S).limit(1);
  if (!row) return null;
  try {
    const { host, voicePort, queryPort, sid, login, passwordEnc } = row;
    return { host, voicePort, queryPort, sid, login, password: decryptSecret(passwordEnc) };
  } catch (e) {
    console.warn(`[teamspeak] senha guardada ilegível: ${(e as Error).message}`);
    return null;
  }
}

export async function saveTsServer(db: AnyDb, cfg: TsConfig, now = new Date()): Promise<void> {
  const { host, voicePort, queryPort, sid, login } = cfg;
  const row = { host, voicePort, queryPort, sid, login, passwordEnc: encryptSecret(cfg.password), connectedAt: now };
  await db.insert(S).values(row).onConflictDoUpdate({ target: S.id, set: row });
}

export async function tsLinkOf(db: AnyDb, playerId: string) {
  const [row] = await db
    .select({ nickname: L.nickname })
    .from(L)
    .where(and(eq(L.playerId, playerId), isNotNull(L.uid)))
    .limit(1);
  return row ? { nickname: row.nickname ?? "" } : null;
}

/** A pessoa está dentro do servidor de voz agora? */
export async function isOnTs(db: AnyDb, ts: TsCall, playerId: string): Promise<boolean> {
  const [row] = await db.select({ uid: L.uid }).from(L).where(eq(L.playerId, playerId)).limit(1);
  return !!row?.uid && (await onlineClients(ts)).some((c) => c.uid === row.uid);
}

/** Quem está no TS agora e ainda não foi ligado a outro jogador. */
export async function linkCandidates(db: AnyDb, ts: TsCall, playerId: string) {
  const online = await onlineClients(ts);
  if (!online.length) return [];
  const taken = await db
    .select({ uid: L.uid })
    .from(L)
    .where(and(ne(L.playerId, playerId), inArray(L.uid, online.map((c) => c.uid))));
  const no = new Set(taken.map((t) => t.uid));
  const seen = new Map<string, string>();
  for (const c of online) if (!no.has(c.uid) && !seen.has(c.uid)) seen.set(c.uid, c.nickname);
  return [...seen].map(([uid, nickname]) => ({ uid, nickname })).sort((a, b) => a.nickname.localeCompare(b.nickname, "pt-BR"));
}

const NICK_CODE_MS = 60 * 60_000;
const NICK_CODE_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/** Código que só o site e o próprio jogador conhecem. Muda de hora em hora e não fica no banco. */
function nickCode(playerId: string, now: Date, back = 0): string {
  const hash = lookupHash(`ts-nick:${playerId}:${Math.floor(now.getTime() / NICK_CODE_MS) - back}`);
  return [...Buffer.from(hash, "base64url").subarray(0, 5)].map((b) => NICK_CODE_CHARS[b % 32]).join("");
}

/** Nome com que a pessoa entra no TS pelo botão do perfil: "Slayde K7P2M" (o TS aceita até 30 letras). */
export const linkNickname = (playerId: string, nickname: string, now = new Date()) =>
  `${nickname.slice(0, 24).trim()} ${nickCode(playerId, now)}`;

/**
 * Liga sozinho quem entrou pelo botão do perfil: o código no nome mostra quem é.
 * `waiting` = ainda não entrou.
 */
export async function linkByNickname(
  db: AnyDb,
  ts: TsCall,
  player: { id: string; nickname: string },
  now = new Date(),
): Promise<Result | { ok: false; waiting: true }> {
  // A hora anterior também vale: a página pode ter ficado aberta.
  const codes = [nickCode(player.id, now), nickCode(player.id, now, 1)];
  const found = (await onlineClients(ts)).find((c) => codes.some((code) => c.nickname.endsWith(` ${code}`)));
  if (!found) return { ok: false, waiting: true };
  const link = {
    uid: found.uid,
    nickname: player.nickname.slice(0, 64),
    linkedAt: now,
    pendingUid: null,
    codeHash: null,
  };
  try {
    await db.insert(L).values({ playerId: player.id, ...link }).onConflictDoUpdate({ target: L.playerId, set: link });
  } catch (e) {
    if (isUniqueViolation(e)) return fail("Esse TeamSpeak já está ligado a outro jogador.");
    throw e;
  }
  return { ok: true };
}

/** Manda um código para a pessoa escolhida no TS: só o dono dela consegue ler. */
export async function requestTsCode(
  db: AnyDb,
  ts: TsCall,
  playerId: string,
  uid: string,
  now = new Date(),
  code = String(randomInt(1_000_000)).padStart(6, "0"),
): Promise<Result> {
  const clients = (await onlineClients(ts)).filter((c) => c.uid === uid);
  if (!clients.length) return fail("Essa pessoa não está mais no TeamSpeak. Procure de novo.");

  // A trava por identidade faz dois pedidos ao mesmo tempo virarem fila:
  // ninguém enche alguém de cutucadas, nem usando várias contas.
  const reserved = await db.transaction(async (t): Promise<Result> => {
    const tx = t as AnyDb;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ts-code:${uid}`}))`);
    const [taken] = await tx.select({ id: L.playerId }).from(L).where(and(eq(L.uid, uid), ne(L.playerId, playerId))).limit(1);
    if (taken) return fail("Esse TeamSpeak já está ligado a outro jogador.");
    const since = new Date(now.getTime() - RESEND_MS);
    const [recent] = await tx
      .select({ id: L.playerId })
      .from(L)
      .where(and(gt(L.codeSentAt, since), sql`(${L.pendingUid} = ${uid} or ${L.playerId} = ${playerId})`))
      .limit(1);
    if (recent) return fail("Um código acabou de ser enviado. Espere um minuto para pedir outro.");
    const pending = {
      pendingUid: uid,
      codeHash: codeHash(playerId, code),
      codeSentAt: now,
      attempts: 0,
    };
    await tx.insert(L).values({ playerId, ...pending }).onConflictDoUpdate({ target: L.playerId, set: pending });
    return { ok: true };
  });
  if (!reserved.ok) return reserved;
  await sendCode(ts, clients.map((c) => c.clid), code);
  return { ok: true };
}

export async function confirmTsCode(
  db: AnyDb,
  ts: TsCall,
  playerId: string,
  code: string,
  now = new Date(),
): Promise<Result> {
  // Conta a tentativa antes de conferir: pedidos em paralelo não furam o limite.
  const [row] = await db
    .update(L)
    .set({ attempts: sql`${L.attempts} + 1` })
    .where(
      and(
        eq(L.playerId, playerId),
        isNotNull(L.pendingUid),
        sql`${L.attempts} < ${MAX_ATTEMPTS}`,
        gt(L.codeSentAt, new Date(now.getTime() - CODE_TTL_MS)),
      ),
    )
    .returning({ uid: L.pendingUid, hash: L.codeHash, attempts: L.attempts });
  if (!row?.uid || !row.hash) return fail("Esse código venceu. Peça outro.");
  if (!sameToken(row.hash, codeHash(playerId, code))) {
    const left = MAX_ATTEMPTS - row.attempts;
    return fail(left > 0 ? "Código errado. Confira a mensagem no TeamSpeak." : "Código errado muitas vezes. Peça outro.");
  }
  const nickname = await onlineClients(ts)
    .then((all) => all.find((c) => c.uid === row.uid)?.nickname ?? null)
    .catch(() => null);
  try {
    await db
      .update(L)
      .set({ uid: row.uid, nickname: nickname?.slice(0, 64) ?? null, linkedAt: now, pendingUid: null, codeHash: null })
      .where(eq(L.playerId, playerId));
  } catch (e) {
    if (isUniqueViolation(e)) return fail("Esse TeamSpeak já está ligado a outro jogador.");
    throw e;
  }
  return { ok: true };
}

export async function unlinkTs(db: AnyDb, playerId: string): Promise<void> {
  await db.delete(L).where(eq(L.playerId, playerId));
}

// ---------- Separar os times ----------

/** O que aconteceu na última vez que o site mexeu no TS por esta partida. */
export type TsState = {
  at: string;
  /** No canal do próprio time na última conferência. */
  placed: string[];
  /** TS ligado, mas fora do servidor de voz. */
  offline: string[];
  /** Sem TS ligado ao perfil. */
  unlinked: string[];
  /** Já levados alguma vez: o automático não puxa de volta quem saiu porque quis. */
  moved: string[];
  error?: string;
};

/**
 * Leva cada jogador para o canal do time dele.
 * - "all": todo mundo (times confirmados, partida liberada, botão).
 * - "new": só quem ainda não foi levado nesta partida (chegou atrasado).
 * `only` limita a um jogador (botão "me leva para o meu time").
 */
export async function placeTeams(
  db: AnyDb,
  ts: TsCall,
  lobbyId: string,
  opts: { mode: "all" | "new"; only?: string } = { mode: "all" },
  now = new Date(),
): Promise<TsState | null> {
  const [m] = await db
    .select({
      id: schema.matches.id,
      state: schema.matches.tsState,
      captainA: schema.matches.captainA,
      captainB: schema.matches.captainB,
    })
    .from(schema.matches)
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
    .where(and(eq(schema.lobbies.id, lobbyId), inArray(schema.lobbies.status, ["veto", "live"])))
    .limit(1);
  if (!m) return null;
  const prev = (m.state as TsState | null) ?? null;
  const everyone = await db
    .select({
      id: schema.players.id,
      nickname: schema.players.nickname,
      isTest: schema.players.isTest,
      team: schema.matchPlayers.team,
      uid: L.uid,
    })
    .from(schema.matchPlayers)
    .innerJoin(schema.players, eq(schema.players.id, schema.matchPlayers.playerId))
    .leftJoin(L, eq(L.playerId, schema.players.id))
    .where(eq(schema.matchPlayers.matchId, m.id));
  const roster = everyone.filter((r) => !r.isTest);
  const nickOf = (id: string | null) => everyone.find((r) => r.id === id)?.nickname;

  const before = new Set(prev?.moved ?? []);
  const linked = roster.filter((r) => r.uid);
  const wanted = linked.filter((r) => (opts.only ? r.id === opts.only : opts.mode === "all" || !before.has(r.id)));
  // Ninguém novo para levar: nem conversa com o TS.
  if (opts.mode === "new" && !wanted.length) return prev;

  const state: TsState = {
    at: now.toISOString(),
    placed: [],
    offline: [],
    unlinked: roster.filter((r) => !r.uid).map((r) => r.id),
    moved: [...before],
  };
  try {
    let online: TsClient[] = [];
    if (linked.length) {
      const ch = await teamChannels(ts);
      online = await onlineClients(ts);
      let touched = false;
      for (const team of ["A", "B"] as const) {
        const uids = new Set(wanted.filter((r) => r.team === team).map((r) => r.uid));
        const clids = online.filter((c) => uids.has(c.uid) && c.cid !== ch[team]).map((c) => c.clid);
        await moveClients(ts, clids, ch[team]);
        touched ||= clids.length > 0;
      }
      // Confere de verdade onde cada um ficou, em vez de confiar no "ok".
      if (touched) online = await onlineClients(ts);
      const where = new Map(online.map((c) => [c.uid, c.cid]));
      for (const r of linked) {
        const cid = where.get(r.uid!);
        if (cid === undefined) state.offline.push(r.id);
        else if (cid === ch[r.team]) state.placed.push(r.id);
      }
      state.moved = [...new Set([...before, ...state.placed])];
      // Por último: o nome do canal nunca atrasa quem está sendo movido.
      if (opts.mode === "all" && !opts.only)
        await nameChannels(ts, ch, { A: nickOf(m.captainA), B: nickOf(m.captainB) });
    }
  } catch (e) {
    state.error = (e as Error).message.slice(0, 200);
    state.placed = prev?.placed ?? [];
    state.offline = prev?.offline ?? [];
  }
  // No automático, só grava (e atualiza a tela de todos) quando algo mudou.
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  if (
    opts.mode === "new" &&
    prev &&
    prev.error === state.error &&
    same(prev.placed, state.placed) &&
    same(prev.offline, state.offline) &&
    same(prev.unlinked, state.unlinked)
  )
    return prev;
  await db.update(schema.matches).set({ tsState: state }).where(eq(schema.matches.id, m.id));
  return state;
}

/**
 * Partida encerrada ou cancelada: quem ficou nos canais dos times volta para
 * o geral e os canais voltam a "Time A" e "Time B". Não mexe em quem já está em outra partida (ex.: "Bora mais uma").
 */
export async function gatherAll(db: AnyDb, ts: TsCall, lobbyId: string): Promise<number> {
  const mp = schema.matchPlayers;
  const rows = await db
    .select({ id: mp.playerId, uid: L.uid })
    .from(schema.matches)
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
    .innerJoin(mp, eq(mp.matchId, schema.matches.id))
    .innerJoin(L, eq(L.playerId, mp.playerId))
    .where(
      and(
        eq(schema.lobbies.id, lobbyId),
        inArray(schema.lobbies.status, ["finished", "cancelled"]),
        isNotNull(L.uid),
      ),
    );
  if (!rows.length) return 0;
  const busy = await db
    .select({ id: mp.playerId })
    .from(mp)
    .innerJoin(schema.matches, eq(schema.matches.id, mp.matchId))
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
    .where(and(inArray(mp.playerId, rows.map((r) => r.id)), inArray(schema.lobbies.status, ["veto", "live"])));
  const playing = new Set(busy.map((b) => b.id));
  const uids = new Set(rows.filter((r) => !playing.has(r.id)).map((r) => r.uid));
  const ch = await teamChannels(ts);
  const clids = (await onlineClients(ts))
    .filter((c) => uids.has(c.uid) && (c.cid === ch.A || c.cid === ch.B))
    .map((c) => c.clid);
  await moveClients(ts, clids, ch.general);
  // Outra partida rolando pode já ter posto o nome dos capitães dela nos canais.
  const [other] = await db
    .select({ id: schema.matches.id })
    .from(schema.matches)
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
    .where(and(isNotNull(schema.matches.tsState), inArray(schema.lobbies.status, ["veto", "live"])))
    .limit(1);
  if (!other) await nameChannels(ts, ch);
  return clids.length;
}
