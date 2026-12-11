/** Para testes: todo mundo do lobby confirma presença. */
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import type { AnyDb } from "@/lib/lobby-db";

export async function checkInAll(db: AnyDb, lobbyId: string) {
  await db
    .update(schema.lobbyPlayers)
    .set({ checkedInAt: new Date() })
    .where(eq(schema.lobbyPlayers.lobbyId, lobbyId));
}
