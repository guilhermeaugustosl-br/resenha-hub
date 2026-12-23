import "server-only";
import { after } from "next/server";
import { getDb } from "@/db";
import type { AnyDb } from "./lobby-db";
import { withTs, type TsCall } from "./teamspeak";
import { gatherAll, placeTeams, tsConfig } from "./teamspeak-db";

/**
 * Roda depois da resposta: o TS lento ou fora do ar nunca atrasa nem derruba
 * o lobby. Sem TS cadastrado não faz nada.
 */
function background(label: string, run: (ts: TsCall, db: AnyDb) => Promise<unknown>) {
  after(async () => {
    try {
      const db = getDb() as AnyDb;
      const cfg = await tsConfig(db);
      if (cfg) await withTs(cfg, (ts) => run(ts, db));
    } catch (e) {
      console.warn(`[teamspeak] ${label}: ${(e as Error).message}`);
    }
  });
}

export const splitTeamsOnTs = (lobbyId: string, mode: "all" | "new" = "all") =>
  background(`separar times do lobby ${lobbyId}`, (ts, db) => placeTeams(db, ts, lobbyId, { mode }));

export const gatherOnTs = (lobbyId: string) =>
  background(`juntar o lobby ${lobbyId}`, (ts, db) => gatherAll(db, ts, lobbyId));
