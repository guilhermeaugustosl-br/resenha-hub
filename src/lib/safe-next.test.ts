import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("mantém caminhos internos", () => {
    expect(safeNext("/redefinir-senha")).toBe("/redefinir-senha");
  });
  it("bloqueia outros sites e valores vazios", () => {
    for (const v of [null, "", "https://mal.com", "//mal.com", "/\\mal.com", "redefinir"])
      expect(safeNext(v)).toBe("/");
  });
});
