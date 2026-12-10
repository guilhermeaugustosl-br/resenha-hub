import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL não configurada");

// prepare: false é exigido pelo pooler de transações do Supabase (porta 6543).
const client = postgres(url, { prepare: false, max: 5 });

export const db = drizzle(client, { schema });
export { schema };
