import { describe, expect, it } from "vitest";
import {
  agendaHref,
  activityLevel,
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
  viewHours,
  voteTimeLabel,
  weekJump,
  weekLabel,
  weekOf,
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

  it("endereço do dia: hoje fica sem data, menos depois das 23h, quando a Agenda abre em amanhã", () => {
    expect(agendaHref("2026-12-14", manha)).toBe("/agenda");
    expect(agendaHref("2026-12-15", manha)).toBe("/agenda?dia=2026-12-15");
    const tarde = new Date("2026-12-15T02:10:00Z"); // 23h10 do dia 14
    expect(defaultDay(tarde)).toBe("2026-12-15");
    expect(agendaHref("2026-12-14", tarde)).toBe("/agenda?dia=2026-12-14");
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

describe("semana", () => {
  // 14/12/2026 é segunda; 20/12 é domingo.
  it("vai de segunda a domingo, inclusive na virada do ano", () => {
    expect(weekOf("2026-12-14")[0]).toBe("2026-12-14");
    expect(weekOf("2026-12-20")).toEqual(weekOf("2026-12-14"));
    expect(weekOf("2027-01-01")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(weekLabel(weekOf("2026-12-14"))).toBe("14 a 20 de dezembro");
    expect(weekLabel(weekOf("2027-01-01"))).toBe("28 de dezembro a 3 de janeiro");
  });

  it("só troca para semana que tem dia para ver", () => {
    expect(weekJump("2026-12-14", 1, manha)).toBeNull();
    expect(weekJump("2026-12-14", -1, manha)).toBe("2026-12-07");
    // No domingo, amanhã já é a outra semana.
    const domingo = new Date("2026-12-20T13:00:00Z");
    expect(weekJump("2026-12-20", 1, domingo)).toBe("2026-12-21");
    expect(weekJump("2026-12-21", 1, domingo)).toBeNull();
    // Fim do histórico (30 dias atrás é sábado, 14/11): para no dia mais antigo.
    expect(weekJump("2026-11-17", -1, manha)).toBe("2026-11-14");
    expect(weekJump("2026-11-14", -1, manha)).toBeNull();
    // Voltando do passado, o mesmo dia da semana ainda não abriu: vai para o mais perto.
    expect(weekJump("2026-12-10", 1, manha)).toBe("2026-12-15");
  });

  it("movimento do dia pelo horário mais cheio", () => {
    expect([0, 1, 4, 5, 9, 10, 14].map(activityLevel)).toEqual([0, 1, 1, 2, 2, 3, 3]);
  });
});

describe("filtros da lista", () => {
  const h = (hour: number, count: number, iVoted = false) => ({ hour, count, iVoted });
  const dia = [h(18, 9, true), h(20, 12), h(21, 10, true), h(22, 12), h(23, 0)];
  const horas = (...a: [Parameters<typeof viewHours>[1], boolean?]) => viewHours(dia, ...a).map((x) => x.hour);

  it("todos, meus e prontos (a partir do mínimo)", () => {
    expect(horas("todos")).toEqual([18, 20, 21, 22, 23]);
    expect(horas("meus")).toEqual([18, 21]);
    expect(horas("prontos")).toEqual([20, 21, 22]);
  });

  it("mais procurados primeiro; empate fica na ordem do dia, sem mexer na lista original", () => {
    expect(horas("todos", true)).toEqual([20, 22, 21, 18, 23]);
    expect(dia[0].hour).toBe(18);
  });
});
