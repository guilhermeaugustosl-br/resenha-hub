import "server-only";
import { after } from "next/server";
import { getDb } from "@/db";
import type { AnyDb } from "./lobby-db";
import { tsCaller, tsConfig } from "./teamspeak";
import { gatherAll, placeTeams } from "./teamspeak-db";

/**
 * Roda depois da resposta: o TS lento ou fora do ar nunca atrasa nem derruba
 * o lobby. Sem TEAMSPEAK_KEY não faz nada.
 */
function background(label: string, run: (ts: ReturnType<typeof tsCaller>, db: AnyDb) => Promise<unknown>) {
  const cfg = tsConfig();
  if (!cfg) return;
  after(async () => {
    try {
      await run(tsCaller(cfg), getDb() as AnyDb);
    } catch (e) {
      console.warn(`[teamspeak] ${label}: ${(e as Error).message}`);
    }
  });
}

export const splitTeamsOnTs = (lobbyId: string, mode: "all" | "new" = "all") =>
  background(`separar times do lobby ${lobbyId}`, (ts, db) => placeTeams(db, ts, lobbyId, { mode }));

export const gatherOnTs = (lobbyId: string) =>
  background(`juntar o lobby ${lobbyId}`, (ts, db) => gatherAll(db, ts, lobbyId));
