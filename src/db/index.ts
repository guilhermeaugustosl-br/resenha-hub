import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

let instance: PostgresJsDatabase<typeof schema> | undefined;

/** Conexão criada só no primeiro uso, para o build não exigir DATABASE_URL. */
export function getDb() {
  if (!instance) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL não configurada");
    // prepare: false é exigido pelo pooler de transações do Supabase (porta 6543).
    instance = drizzle(postgres(url, { prepare: false, max: 5 }), { schema });
  }
  return instance;
}

export { schema };
