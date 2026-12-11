// Zera o banco local e cria os jogadores antes da rodada de testes.
import { resetDatabase } from "./db.mjs";

export default async function globalSetup() {
  await resetDatabase(process.env.DATABASE_URL!);
}
