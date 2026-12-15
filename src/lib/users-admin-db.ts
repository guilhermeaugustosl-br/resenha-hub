/** Leitura da aba Usuários do Gerenciamento interno. */
import { and, asc, eq, ilike, inArray, isNotNull, ne, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import type { AnyDb } from "./lobby-db";
import type { Role } from "./permissions";

export type AdminUserRow = {
  id: string;
  nickname: string;
  role: Role;
  status: "active" | "suspended" | "deleted";
  email: string | null;
  steamId64: string | null;
  mu: number;
  sigma: number;
  isTest: boolean;
  games: number;
  createdAt: Date;
};

/** Jogadores reais não excluídos, com e-mail do login e partidas jogadas. */
export async function listAdminUsers(
  db: AnyDb,
  filter: { q?: string; role?: Role } = {},
): Promise<AdminUserRow[]> {
  const p = schema.players;
  const played = db
    .select({
      playerId: schema.matchPlayers.playerId,
      n: sql<number>`count(*)::int`.as("n"),
    })
    .from(schema.matchPlayers)
    .where(isNotNull(schema.matchPlayers.muAfter))
    .groupBy(schema.matchPlayers.playerId)
    .as("played");
  const email = sql<string | null>`(select u.email::text from auth.users u where u.id = ${p.userId})`;
  const q = filter.q?.trim();
  const rows = await db
    .select({
      id: p.id,
      nickname: p.nickname,
      role: p.role,
      status: p.status,
      email,
      steamId64: p.steamId64,
      mu: p.ratingMu,
      sigma: p.ratingSigma,
      isTest: p.isTest,
      games: played.n,
      createdAt: p.createdAt,
    })
    .from(p)
    .leftJoin(played, eq(played.playerId, p.id))
    .where(
      and(
        ne(p.status, "deleted"),
        eq(p.isTest, false),
        filter.role ? eq(p.role, filter.role) : undefined,
        q
          ? sql`(${ilike(p.nickname, `%${q}%`)} or ${email} ilike ${`%${q}%`} or ${p.steamId64} = ${q})`
          : undefined,
      ),
    )
    .orderBy(asc(sql`lower(${p.nickname})`));
  return rows.map((r) => ({ ...r, games: Number(r.games ?? 0) }));
}

export async function getAdminUser(db: AnyDb, id: string): Promise<AdminUserRow | null> {
  const p = schema.players;
  const [row] = await db
    .select({
      id: p.id,
      nickname: p.nickname,
      role: p.role,
      status: p.status,
      email: sql<string | null>`(select u.email::text from auth.users u where u.id = ${p.userId})`,
      steamId64: p.steamId64,
      mu: p.ratingMu,
      sigma: p.ratingSigma,
      isTest: p.isTest,
      games: sql<number>`(select count(*)::int from match_players mp where mp.player_id = ${p.id} and mp.mu_after is not null)`,
      createdAt: p.createdAt,
    })
    .from(p)
    .where(and(eq(p.id, id), ne(p.status, "deleted")))
    .limit(1);
  return row ? { ...row, games: Number(row.games ?? 0) } : null;
}

/** Quantos jogadores de teste existem (para o botão de limpar). */
export async function countTestPlayers(db: AnyDb): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.players)
    .where(and(eq(schema.players.isTest, true), inArray(schema.players.status, ["active", "suspended"])));
  return Number(r?.n ?? 0);
}
