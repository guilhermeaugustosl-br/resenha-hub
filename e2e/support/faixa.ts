import type { Page } from "@playwright/test";
import type { Sql } from "postgres";
import { players } from "./flow";

export const faixaDe = (p: Page) => p.getByRole("complementary", { name: "Seu mix agora" });

/** Lobby com as `quantos` primeiras contas de teste, direto no banco. */
export async function lobbyCom(sql: Sql, quantos: number) {
  const nicks = players.slice(0, quantos).map((p) => p.nick);
  const [{ id }] = await sql<{ id: string }[]>`insert into lobbies (created_by) select id from players where nickname = ${nicks[0]} returning id`;
  await sql`insert into lobby_players (lobby_id, player_id) select ${id}, id from players where nickname = any(${nicks})`;
  return id;
}

/** O lobby lota e o check-in abre, com 4 minutos para confirmar. */
export async function abrirCheckin(sql: Sql, id: string) {
  await sql`insert into lobby_players (lobby_id, player_id)
    select ${id}, id from players where nickname = any(${players.slice(0, 10).map((p) => p.nick)}) on conflict do nothing`;
  await sql`update lobby_players set checkin_due_at = now() + interval '4 minutes' where lobby_id = ${id}`;
  await sql`update lobbies set status = 'full' where id = ${id}`;
}

export async function apagarLobby(sql: Sql, id: string) {
  await sql`delete from match_maps where match_id in (select id from matches where lobby_id = ${id})`;
  await sql`delete from matches where lobby_id = ${id}`;
  await sql`delete from lobbies where id = ${id}`;
}
