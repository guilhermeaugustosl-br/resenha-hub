import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb } from "@/test/pglite";
import type { AnyDb } from "./lobby-db";
import { pessoasParaSortear } from "./montar-times-db";

let db: AnyDb;
beforeEach(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: AnyDb });
}, 30_000);

describe("lista do Montar times (RH-BL-6)", () => {
  it("mostra só jogadores reais e ativos, em ordem de nick", async () => {
    await db.insert(schema.players).values([
      { nickname: "zeca" },
      { nickname: "ana" },
      { nickname: "bot1", isTest: true },
      { nickname: "Peppa_antigo", status: "deleted" },
      { nickname: "suspenso", status: "suspended" },
    ]);
    const nomes = (await pessoasParaSortear(db)).map((p) => p.nickname);
    expect(nomes).toEqual(["ana", "zeca"]);
  });
});
