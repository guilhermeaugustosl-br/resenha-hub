/** Lobbies em andamento (lista de /lobbies e painel do início). */
import { desc, eq, inArray, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import type { AnyDb } from "./lobby-db";
import type { LobbyStatus } from "./lobby";

export type ActiveLobby = {
  id: string;
  status: LobbyStatus;
  format: "bo1" | "bo3";
  practice: boolean;
  maxPlayers: number;
  scheduledAt: Date | null;
  createdAt: Date;
  organizer: string | null;
  confirmed: number;
  waiting: number;
  iAmIn: boolean;
  /** Quem está confirmado, na ordem de entrada (para mostrar os rostos no cartão). */
  faces: { nickname: string; avatarUrl: string | null }[];
};

export async function activeLobbies(db: AnyDb, meId: string, limit = 30): Promise<ActiveLobby[]> {
  const l = schema.lobbies;
  const lp = schema.lobbyPlayers;
  return db
    .select({
      id: l.id,
      status: l.status,
      format: l.format,
      practice: l.practice,
      maxPlayers: l.maxPlayers,
      scheduledAt: l.scheduledAt,
      createdAt: l.createdAt,
      organizer: schema.players.nickname,
      confirmed: sql<number>`(select count(*)::int from ${lp} where ${lp.lobbyId} = ${l.id} and not ${lp.waitlist})`,
      waiting: sql<number>`(select count(*)::int from ${lp} where ${lp.lobbyId} = ${l.id} and ${lp.waitlist})`,
      iAmIn: sql<boolean>`exists(select 1 from ${lp} where ${lp.lobbyId} = ${l.id} and ${lp.playerId} = ${meId})`,
      faces: sql<ActiveLobby["faces"]>`(select coalesce(json_agg(json_build_object('nickname', p.nickname, 'avatarUrl', p.avatar_url) order by ${lp.joinedAt}, ${lp.playerId}), '[]'::json) from ${lp} join ${schema.players} p on p.id = ${lp.playerId} where ${lp.lobbyId} = ${l.id} and not ${lp.waitlist})`,
    })
    .from(l)
    .leftJoin(schema.players, eq(schema.players.id, l.createdBy))
    .where(inArray(l.status, ["open", "full", "balancing", "veto", "live"]))
    .orderBy(sql`${l.scheduledAt} asc nulls last`, desc(l.createdAt))
    .limit(limit) as Promise<ActiveLobby[]>;
}
