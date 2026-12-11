import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { createTestDb } from "@/test/pglite";

describe("índices e tempo real do banco", () => {
  it("toda chave estrangeira do public tem um índice que começa por ela", async () => {
    const { client } = await createTestDb();
    // Mesmo critério do advisor do Supabase (unindexed_foreign_keys).
    const { rows } = await client.query<{ fk: string }>(`
      select c.conrelid::regclass::text || '.' || c.conname as fk
      from pg_constraint c
      join pg_namespace n on n.oid = c.connamespace
      where c.contype = 'f' and n.nspname = 'public'
        and not exists (
          select 1 from pg_index i
          where i.indrelid = c.conrelid
            and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] = c.conkey
        )
      order by 1
    `);
    expect(rows.map((r) => r.fk)).toEqual([]);
  });

  it("a migração 0011 põe match_maps na publicação do Realtime, sem erro se rodar de novo", async () => {
    const client = new PGlite();
    await client.exec(`
      create table match_maps (match_id uuid, "order" smallint, map_id uuid);
      create table lobbies (id uuid);
      create publication supabase_realtime for table lobbies;
    `);
    const sql = readFileSync(join(process.cwd(), "drizzle/0011_fk_indexes_realtime.sql"), "utf8");
    const block = sql.slice(sql.indexOf("DO $$"));
    await client.exec(block);
    await client.exec(block);
    const { rows } = await client.query<{ tablename: string }>(
      `select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1`,
    );
    expect(rows.map((r) => r.tablename)).toEqual(["lobbies", "match_maps"]);
  });
});
