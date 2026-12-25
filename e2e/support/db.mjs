// Banco Postgres de verdade para os testes ponta a ponta: zera, aplica as
// migrações do drizzle/ e cria os jogadores de teste. Nunca rode isto apontando
// para o Supabase: o script recusa qualquer host que não seja local.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

export const E2E_PASSWORD = "senha-de-teste-e2e";

// O que o Supabase já traz pronto e as migrações esperam encontrar
// (o mesmo de src/test/pglite.ts, mais a coluna de senha do auth falso).
const SUPABASE_STUBS = `
  create schema if not exists auth;
  create table if not exists auth.users (id uuid primary key, email varchar, email_confirmed_at timestamptz, invited_at timestamptz);
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    ), '')::uuid $$;
  grant usage on schema auth to public;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
  end $$;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

/** Organizador (admin) + 9 jogadores (um 5x5) + 1 reserva para a fila de espera. */
export const PLAYERS = [
  { nick: "Organizador", role: "admin" },
  ...["Bala", "Cacau", "Dentinho", "Espeto", "Farofa", "Gordo", "Hulk", "Ivete", "Jamanta", "Kiko"].map(
    (nick) => ({ nick, role: "member" }),
  ),
].map((p, i) => ({
  ...p,
  email: `${p.nick.toLowerCase()}@e2e.local`,
  steamId64: `76561198${String(10_000_000 + i).padStart(9, "0")}`,
}));

export function assertLocal(url) {
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "postgres"].includes(host))
    throw new Error(`E2E só roda em banco local (recebi ${host}).`);
}

export async function resetDatabase(url) {
  assertLocal(url);
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql.unsafe(`
      drop schema if exists public cascade;
      drop schema if exists private cascade;
      drop schema if exists auth cascade;
      drop schema if exists drizzle cascade;
      create schema public;
      grant usage on schema public to public;
    `);
    await sql.unsafe(SUPABASE_STUBS);
    const dir = join(process.cwd(), "drizzle");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      for (const stmt of readFileSync(join(dir, file), "utf8").split("--> statement-breakpoint")) {
        if (stmt.trim()) await sql.unsafe(stmt);
      }
    }
    // Contas antigas: em conta nova o tour abre sozinho (e2e/convite.spec.ts cobre).
    for (const p of PLAYERS) {
      const [u] = await sql`insert into auth.users (id, email) values (gen_random_uuid(), ${p.email}) returning id`;
      await sql`
        insert into players (user_id, nickname, role, steam_id64, created_at)
        values (${u.id}, ${p.nick}, ${p.role}, ${p.steamId64}, now() - interval '30 days')`;
    }
  } finally {
    await sql.end();
  }
}
