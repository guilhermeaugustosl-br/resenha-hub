import { describe, expect, it } from "vitest";
import type { ActiveLobby } from "@/lib/lobby-list-db";
import { splitLobbies } from "./lobby-card";

const lobby = (id: string, iAmIn = false) => ({ id, iAmIn }) as ActiveLobby;

describe("splitLobbies", () => {
  it("destaca o lobby em que estou e não repete na lista", () => {
    const { main, others } = splitLobbies([lobby("a"), lobby("b", true), lobby("c")]);
    expect(main?.id).toBe("b");
    expect(others.map((r) => r.id)).toEqual(["a", "c"]);
  });
  it("sem lobby meu, destaca o primeiro; sem lobby nenhum, nada", () => {
    expect(splitLobbies([lobby("a"), lobby("b")]).main?.id).toBe("a");
    expect(splitLobbies([])).toEqual({ main: null, others: [] });
  });
});
