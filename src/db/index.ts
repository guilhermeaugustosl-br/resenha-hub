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
    // max_pipeline: 1 impede o postgres-js de empilhar várias consultas na mesma conexão
    // quando as 5 estão ocupadas. O pooler (Supavisor, modo transação) se perde com isso e
    // a consulta fica parada para sempre ("active / ClientRead" no Postgres): a página
    // inicial carregava 7 consultas ao mesmo tempo e travava no esqueleto de carregamento.
    instance = drizzle(postgres(url, { prepare: false, max: 5, max_pipeline: 1 }), { schema });
  }
  return instance;
}

export { schema };
