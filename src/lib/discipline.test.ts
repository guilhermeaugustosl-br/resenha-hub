import { describe, expect, it } from "vitest";
import { checkinDueAt, checkinIsOpen, DEFAULT_SETTINGS as S, hoursLabel, nextPenalty, parseLadder } from "./discipline";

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

describe("escada de punições", () => {
  it("1ª falta advertência, depois 24 h, 3 dias, 1 semana e para no último degrau", () => {
    expect(nextPenalty(0, S.ladderHours)).toEqual({ kind: "warning" });
    expect(nextPenalty(1, S.ladderHours)).toEqual({ kind: "suspension", hours: 24 });
    expect(nextPenalty(2, S.ladderHours)).toEqual({ kind: "suspension", hours: 72 });
    expect(nextPenalty(3, S.ladderHours)).toEqual({ kind: "suspension", hours: 168 });
    expect(nextPenalty(9, S.ladderHours)).toEqual({ kind: "suspension", hours: 168 });
  });
  it("lê a escada digitada e recusa degrau que diminui", () => {
    expect(parseLadder("0, 24, 72,168")).toEqual([0, 24, 72, 168]);
    expect(parseLadder("0 12 6")).toBeNull();
    expect(parseLadder("abc")).toBeNull();
    expect(parseLadder("")).toBeNull();
  });
  it("rótulos", () => {
    expect(hoursLabel(0)).toBe("advertência");
    expect(hoursLabel(24)).toBe("1 dia");
    expect(hoursLabel(72)).toBe("3 dias");
    expect(hoursLabel(168)).toBe("1 semana");
    expect(hoursLabel(6)).toBe("6 h");
  });
});
