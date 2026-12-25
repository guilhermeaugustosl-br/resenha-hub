import { describe, expect, it } from "vitest";
import { parseRecado } from "./recado-texto";

describe("recado", () => {
  it("lê o que a ação gravou", () => {
    const r = { id: "1", titulo: "Você saiu do lobby", texto: "Sua vaga ficou livre.", tom: "neutro" };
    expect(parseRecado(JSON.stringify(r))).toEqual(r);
  });
  it("ignora cookie estragado e corta texto longo", () => {
    for (const raw of [undefined, "", "{", "null", "1", '{"id":1,"titulo":"x"}', '{"id":"1","titulo":""}'])
      expect(parseRecado(raw), String(raw)).toBeNull();
    expect(parseRecado(JSON.stringify({ id: "1", titulo: "a".repeat(500), tom: "outro" }))).toMatchObject({
      titulo: "a".repeat(80),
      tom: "ok",
    });
  });
});
