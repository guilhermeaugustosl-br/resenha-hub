/**
 * Avisos que o robô do WhatsApp (whatsapp-bot/) manda no grupo. O robô pergunta
 * de tempos em tempos e guarda o que já mandou; aqui só sai o que vale agora.
 */
import { and, asc, eq, gt, lte, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { dateTimeBR, formatLabel } from "./format";
import type { AnyDb } from "./lobby-db";

export type GroupMessage = { id: string; text: string };

/** Espera um pouco: lobby aberto por engano e cancelado em seguida não vai para o grupo. */
export const WAIT_MS = 60_000;
/** Robô que ficou desligado não manda aviso velho. */
export const MAX_AGE_MS = 30 * 60_000;

/** Nick não vira negrito nem marcação no WhatsApp, e não quebra a linha. */
const plain = (s: string) => s.replace(/[*_~`@\s]+/g, " ").trim();

export function lobbyGroupText(v: {
  lobbyId: string;
  creator: string;
  format: "bo1" | "bo3";
  practice: boolean;
  rematch: boolean;
  scheduledAt: Date | null;
  free: number;
  site: string;
}): string {
  const kind = `${formatLabel[v.format]}${v.practice ? " de treino" : ""}`;
  const when = v.scheduledAt ? `, ${dateTimeBR.format(v.scheduledAt)}` : "";
  return [
    `🎮 *${v.rematch ? "Vai ter mais uma!" : "Lobby aberto!"}* ${kind}${when}`,
    `${plain(v.creator) || "Um organizador"} abriu. ${v.free === 1 ? "Falta 1 pessoa" : `Faltam ${v.free} pessoas`}.`,
    `${v.site}/lobbies/${v.lobbyId}`,
  ].join("\n");
}

/** Lobbies abertos agora há pouco, ainda com vaga. */
export async function groupMessages(db: AnyDb, site: string, now = new Date()): Promise<GroupMessage[]> {
  const l = schema.lobbies;
  const lp = schema.lobbyPlayers;
  const rows = await db
    .select({
      id: l.id,
      format: l.format,
      practice: l.practice,
      rematchOf: l.rematchOf,
      scheduledAt: l.scheduledAt,
      maxPlayers: l.maxPlayers,
      creator: schema.players.nickname,
      confirmed: sql<number>`(select count(*)::int from ${lp} where ${lp.lobbyId} = ${l.id} and not ${lp.waitlist})`,
    })
    .from(l)
    .innerJoin(schema.players, eq(schema.players.id, l.createdBy))
    .where(
      and(
        eq(l.status, "open"),
        lte(l.createdAt, new Date(now.getTime() - WAIT_MS)),
        gt(l.createdAt, new Date(now.getTime() - MAX_AGE_MS)),
      ),
    )
    .orderBy(asc(l.createdAt))
    .limit(5);
  return rows
    .map((r) => ({ ...r, free: r.maxPlayers - Number(r.confirmed) }))
    .filter((r) => r.free > 0)
    .map((r) => ({
      id: `lobby:${r.id}`,
      text: lobbyGroupText({ ...r, lobbyId: r.id, rematch: !!r.rematchOf, site }),
    }));
}
