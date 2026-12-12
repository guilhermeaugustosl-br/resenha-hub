import { describe, expect, it } from "vitest";
import { checkinDueAt, checkinIsOpen, DEFAULT_SETTINGS as S } from "./discipline";

const t = (iso: string) => new Date(iso);

describe("check-in", () => {
  it("lobby sem horário abre o check-in na hora", () => {
    expect(checkinIsOpen(t("2026-12-11T20:00:00Z"), null, S)).toBe(true);
  });
  it("lobby marcado só abre 15 min antes", () => {
    const at = t("2026-12-11T22:00:00Z");
    expect(checkinIsOpen(t("2026-12-11T21:44:00Z"), at, S)).toBe(false);
    expect(checkinIsOpen(t("2026-12-11T21:45:00Z"), at, S)).toBe(true);
  });
  it("prazo: 5 min a partir de agora, mas nunca antes do horário + 5", () => {
    expect(checkinDueAt(t("2026-12-11T20:00:00Z"), null, S)).toEqual(t("2026-12-11T20:05:00Z"));
    expect(checkinDueAt(t("2026-12-11T21:50:00Z"), t("2026-12-11T22:00:00Z"), S)).toEqual(t("2026-12-11T22:05:00Z"));
    expect(checkinDueAt(t("2026-12-11T22:10:00Z"), t("2026-12-11T22:00:00Z"), S)).toEqual(t("2026-12-11T22:15:00Z"));
  });
});
