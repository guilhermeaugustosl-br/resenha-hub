import { describe, expect, it } from "vitest";
import {
  addDays,
  agendaHours,
  brNow,
  canVote,
  dayLabel,
  defaultDay,
  interestText,
  isViewableDay,
  mySummary,
  needsLobby,
  organizerSlots,
  slotLocalValue,
  slotOf,
  slotStart,
  voteTimeLabel,
} from "./agenda";

// 14/12/2026 10:00 em Brasília = 13:00 UTC.
const manha = new Date("2026-12-14T13:00:00Z");

describe("agenda", () => {
  it("horários de 15h a 23h", () => {
    expect(agendaHours()).toEqual([15, 16, 17, 18, 19, 20, 21, 22, 23]);
  });

  it("dia e hora em Brasília, inclusive perto da meia-noite UTC", () => {
    expect(brNow(manha)).toMatchObject({ day: "2026-12-14", hour: 10 });
    // 02:30 UTC do dia 15 ainda é 23:30 do dia 14 em Brasília.
    expect(brNow(new Date("2026-12-15T02:30:00Z"))).toMatchObject({ day: "2026-12-14", hour: 23 });
  });

  it("início do horário e volta", () => {
    const d = slotStart({ day: "2026-12-14", hour: 20 });
    expect(d.toISOString()).toBe("2026-12-14T23:00:00.000Z");
    expect(slotOf(d)).toEqual({ day: "2026-12-14", hour: 20 });
    expect(slotOf(new Date("2026-12-14T23:30:00Z"))).toBeNull(); // 20:30
    expect(slotOf(slotStart({ day: "2026-12-14", hour: 10 }))).toBeNull(); // fora da agenda
    expect(slotLocalValue({ day: "2026-12-14", hour: 20 })).toBe("2026-12-14T20:00");
  });

  it("vota até o horário começar, só hoje e amanhã", () => {
    expect(canVote({ day: "2026-12-14", hour: 15 }, manha)).toBe(true);
    expect(canVote({ day: "2026-12-14", hour: 15 }, new Date("2026-12-14T18:00:00Z"))).toBe(false); // 15:00 em ponto
    expect(canVote({ day: "2026-12-15", hour: 20 }, manha)).toBe(true);
    expect(canVote({ day: "2026-12-16", hour: 20 }, manha)).toBe(false);
    expect(canVote({ day: "2026-12-14", hour: 14 }, manha)).toBe(false);
  });

  it("depois que 23h começa, a agenda mostra amanhã", () => {
    expect(defaultDay(manha)).toBe("2026-12-14");
    expect(defaultDay(new Date("2026-12-15T02:10:00Z"))).toBe("2026-12-15");
  });

  it("rótulos de dia", () => {
    expect(dayLabel("2026-12-14", manha)).toBe("hoje");
    expect(dayLabel(addDays("2026-12-14", 1), manha)).toBe("amanhã");
    expect(dayLabel("2026-12-13", manha)).toBe("ontem");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("consulta dias passados até 30 dias, nunca depois de amanhã", () => {
    expect(isViewableDay("2026-12-13", manha)).toBe(true);
    expect(isViewableDay("2026-11-14", manha)).toBe(true);
    expect(isViewableDay("2026-11-13", manha)).toBe(false);
    expect(isViewableDay("2026-12-15", manha)).toBe(true);
    expect(isViewableDay("2026-12-16", manha)).toBe(false);
    expect(isViewableDay("lixo", manha)).toBe(false);
  });

  it("horário do voto em Brasília, com segundos", () => {
    // 22:58:07 UTC = 19:58:07 em Brasília.
    expect(voteTimeLabel(new Date("2026-12-14T22:58:07Z"))).toBe("14/12 às 19:58:07");
    // Virada do dia: 01:05 UTC do dia 15 ainda é 22:05 do dia 14.
    expect(voteTimeLabel(new Date("2026-12-15T01:05:00Z"))).toBe("14/12 às 22:05:00");
  });
});

describe("texto para o WhatsApp", () => {
  it("lista só horários com gente e marca quem bateu 10", async () => {
    const { shareText } = await import("./agenda");
    const t = shareText("2026-12-14", [{ hour: 15, count: 0 }, { hour: 20, count: 11 }, { hour: 21, count: 8 }], "https://x/agenda", manha);
    expect(t).toBe("🎮 Mix hoje na Resenha\n20h: 11/10 ✅\n21h: 8/10\n\nMarca seus horários aqui: https://x/agenda");
  });
});

describe("textos e painel do organizador", () => {
  it("resumo pessoal do dia", () => {
    expect(mySummary([18, 20, 21])).toBe("Você marcou 3 horários: 18h, 20h e 21h.");
    expect(mySummary([20])).toBe("Você marcou 1 horário: 20h.");
    expect(mySummary([])).toBe("Você ainda não marcou nenhum horário.");
    expect(mySummary([], true)).toBe("Você não marcou nenhum horário.");
  });

  it("o que falta em cada horário", () => {
    expect([0, 7, 9, 10, 13].map(interestText)).toEqual([
      "Ninguém marcou",
      "Faltam 3 pessoas",
      "Falta 1 pessoa",
      "Mínimo atingido",
      "Mínimo atingido",
    ]);
  });

  it("organizador vê só quem bateu o mínimo e o que precisa de lobby", () => {
    const h = (hour: number, count: number, open = true, status?: string) => ({ hour, count, open, lobby: status ? { status } : null });
    const hours = [
      h(15, 12, false), // passou sem lobby
      h(16, 10, false, "live"),
      h(17, 10, false, "finished"),
      h(18, 9),
      h(19, 10),
      h(20, 11, true, "open"),
      h(21, 3, true, "open"),
    ];
    expect(organizerSlots(hours).map((x) => x.hour)).toEqual([16, 19, 20]);
    expect(hours.filter(needsLobby).map((x) => x.hour)).toEqual([19]);
  });
});
