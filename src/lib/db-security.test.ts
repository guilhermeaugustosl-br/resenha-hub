/** Regras do banco que protegem a API pública do Supabase (anon key no navegador). */
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "@/test/pglite";

type Row = Record<string, unknown>;
let query: (sql: string) => Promise<Row[]>;

/** Tabelas que só o servidor acessa: sem política e sem leitura pela API. */
const SERVER_ONLY = ["access_requests", "audit_log", "community_links", "game_servers", "invites", "login_attempts", "teamspeak_links", "teamspeak_server"];

beforeAll(async () => {
  const { client } = await createTestDb();
  query = async (sql) => (await client.query<Row>(sql)).rows;
});

async function tables(): Promise<string[]> {
  const rows = await query(
    `select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' order by 1`,
  );
  return rows.map((r) => String(r.name));
}

describe("segurança do banco", () => {
  it("toda tabela pública tem RLS ligado", async () => {
    const rows = await query(
      `select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it("tabelas só do servidor não têm política nenhuma", async () => {
    const rows = await query(
      `select polrelid::regclass::text as t from pg_policy
       where polrelid::regclass::text = any(array['${SERVER_ONLY.join("','")}'])`,
    );
    expect(rows).toEqual([]);
  });

  it("políticas existentes são só de leitura e só para quem está logado", async () => {
    const rows = await query(
      `select polrelid::regclass::text as t, polname, polcmd::text as cmd,
              array(select rolname from pg_roles where oid = any(polroles))::text as roles
       from pg_policy`,
    );
    for (const r of rows) {
      expect(r.cmd, `${r.t}.${r.polname}`).toBe("r");
      expect(r.roles, `${r.t}.${r.polname}`).toBe("{authenticated}");
    }
  });

  it("visitante sem login (anon) não tem permissão em tabela nenhuma", async () => {
    for (const t of await tables()) {
      const [r] = await query(
        `select has_table_privilege('anon', 'public.${t}', 'SELECT,INSERT,UPDATE,DELETE') as any`,
      );
      expect(r.any, t).toBe(false);
    }
  });

  it("logado não escreve em nada pela API, e não lê as tabelas do servidor", async () => {
    for (const t of await tables()) {
      const [r] = await query(
        `select has_table_privilege('authenticated', 'public.${t}', 'INSERT,UPDATE,DELETE,TRUNCATE') as w,
                has_table_privilege('authenticated', 'public.${t}', 'SELECT') as r`,
      );
      expect(r.w, `${t} escrita`).toBe(false);
      if (SERVER_ONLY.includes(t)) expect(r.r, `${t} leitura`).toBe(false);
    }
  });

  it("função usada no RLS fica fora da API e não roda para anon", async () => {
    const [r] = await query(
      `select n.nspname as schema, p.prosecdef as definer,
              has_function_privilege('anon', p.oid, 'EXECUTE') as anon
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where p.proname = 'is_active_member'`,
    );
    expect(r).toEqual({ schema: "private", definer: true, anon: false });
  });
});

describe("tabela nova criada depois das migrações", () => {
  it("já nasce sem permissão para anon e sem escrita para logados", async () => {
    await query(`create table public.tabela_nova (id int primary key)`);
    const [r] = await query(
      `select has_table_privilege('anon', 'public.tabela_nova', 'SELECT') as anon,
              has_table_privilege('authenticated', 'public.tabela_nova', 'INSERT,UPDATE,DELETE') as w`,
    );
    expect(r).toEqual({ anon: false, w: false });
    await query(`drop table public.tabela_nova`);
  });
});
