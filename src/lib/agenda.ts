/**
 * Agenda de disponibilidade: substitui a enquete "Mix hj" do WhatsApp.
 * Funções puras (sem banco). Tudo no fuso de Brasília (sem horário de verão).
 *
 * Regras (decididas pelo Gui em 14/12):
 * - A agenda existe sozinha todo dia; ninguém precisa criar.
 * - Horários de 15h a 23h, voto múltiplo.
 * - Ao bater 10 num horário, organizador abre o lobby.
 * - Votar NÃO garante vaga: a vaga é de quem entra no lobby criado.
 * - Na hora cheia o horário fecha (ninguém marca nem desmarca mais) e o
 *   registro de quando cada um votou fica visível, para conferência (15/12).
 * - Dá para marcar de hoje até o domingo da semana que vem (25/12).
 */

export const AGENDA = {
  firstHour: 15,
  lastHour: 23,
  /** Quantos precisam marcar o horário para valer abrir lobby. */
  minPlayers: 10,
  /** Quantos dias para trás dá para consultar o registro dos votos. */
  historyDays: 30,
} as const;

/** Brasília é UTC-3 o ano todo desde 2019. */
const OFFSET_MS = 3 * 60 * 60 * 1000;

export type Slot = { day: string; hour: number };

export const agendaHours = (): number[] =>
  Array.from({ length: AGENDA.lastHour - AGENDA.firstHour + 1 }, (_, i) => AGENDA.firstHour + i);

export const isAgendaHour = (h: number) => Number.isInteger(h) && h >= AGENDA.firstHour && h <= AGENDA.lastHour;

export const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** Dia e hora "de parede" em Brasília. */
export function brNow(now: Date = new Date()): { day: string; hour: number; minute: number } {
  const local = new Date(now.getTime() - OFFSET_MS);
  return {
    day: local.toISOString().slice(0, 10),
    hour: local.getUTCHours(),
    minute: local.getUTCMinutes(),
  };
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Instante em que o horário começa. */
export function slotStart({ day, hour }: Slot): Date {
  return new Date(`${day}T${String(hour).padStart(2, "0")}:00:00-03:00`);
}

/** Valor para o campo datetime-local do formulário de lobby. */
export const slotLocalValue = ({ day, hour }: Slot) => `${day}T${String(hour).padStart(2, "0")}:00`;

/** Se a data é exatamente um horário da agenda (hora cheia entre 15h e 23h). */
export function slotOf(date: Date): Slot | null {
  const local = new Date(date.getTime() - OFFSET_MS);
  if (local.getUTCMinutes() !== 0 || local.getUTCSeconds() !== 0) return null;
  const hour = local.getUTCHours();
  if (!isAgendaHour(hour)) return null;
  return { day: local.toISOString().slice(0, 10), hour };
}

/** Último dia que aceita marcação: o domingo da semana que vem. Sempre sobra ao menos uma semana à frente. */
export const lastOpenDay = (now: Date = new Date()): string => weekOf(addDays(brNow(now).day, 7))[6];

/** Dá para marcar/desmarcar até o horário começar, de hoje até `lastOpenDay`. */
export function canVote(slot: Slot, now: Date = new Date()): boolean {
  if (!isAgendaHour(slot.hour) || !isDay(slot.day)) return false;
  if (slot.day > lastOpenDay(now)) return false;
  return now.getTime() < slotStart(slot).getTime();
}

/** Dia que a agenda mostra por padrão: hoje, ou amanhã depois que o último horário começou. */
export function defaultDay(now: Date = new Date()): string {
  const { day, hour } = brNow(now);
  return hour >= AGENDA.lastHour ? addDays(day, 1) : day;
}

/**
 * Endereço de um dia. Hoje fica sem data, para a página aberta não envelhecer; depois das
 * 23h `/agenda` já abre em amanhã, então hoje precisa dizer o dia.
 */
export function agendaHref(day: string, now: Date = new Date()): string {
  return day === brNow(now).day && day === defaultDay(now) ? "/agenda" : `/agenda?dia=${day}`;
}

/** Um dia que aceita marcação ou um dos últimos AGENDA.historyDays dias (só consulta). */
export function isViewableDay(day: string, now: Date = new Date()): boolean {
  if (!isDay(day)) return false;
  return day <= lastOpenDay(now) && day >= addDays(brNow(now).day, -AGENDA.historyDays);
}

/** Os sete dias da semana do dia dado, de segunda a domingo. */
export function weekOf(day: string): string[] {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  const monday = addDays(day, -((weekday + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/**
 * Dia que abre ao ir para a semana anterior (-1) ou seguinte (1): o mesmo dia da
 * semana, ou o mais perto dele que dá para ver. `null` quando não há nada para ver lá.
 */
export function weekJump(day: string, dir: -1 | 1, now: Date = new Date()): string | null {
  const days = weekOf(addDays(day, 7 * dir)).filter((d) => isViewableDay(d, now));
  if (!days.length) return null;
  const same = addDays(day, 7 * dir);
  if (days.includes(same)) return same;
  return dir === 1 ? days[days.length - 1] : days[0];
}

/** "21 a 27 de dezembro" ou "28 de dezembro a 3 de janeiro". */
export function weekLabel(days: string[]): string {
  const [first, last] = [days[0], days[days.length - 1]];
  const month = (d: string) => monthBR.format(new Date(`${d}T12:00:00Z`));
  const from = month(first) === month(last) ? "" : ` de ${month(first)}`;
  return `${Number(first.slice(8))}${from} a ${Number(last.slice(8))} de ${month(last)}`;
}

/** Movimento de um dia pelo horário mais cheio: 0 (ninguém), 1 (até 4), 2 (5 a 9) ou 3 (bateu o mínimo). */
export function activityLevel(peak: number): 0 | 1 | 2 | 3 {
  if (peak <= 0) return 0;
  if (peak >= AGENDA.minPlayers) return 3;
  return peak >= AGENDA.minPlayers / 2 ? 2 : 1;
}

const monthBR = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" });

const voteTimeBR = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});

/** "14/12 às 19:58:07", no horário de Brasília. */
export function voteTimeLabel(at: Date): string {
  const parts = Object.fromEntries(voteTimeBR.formatToParts(new Date(at.getTime() - OFFSET_MS)).map((p) => [p.type, p.value]));
  return `${parts.day}/${parts.month} às ${parts.hour}:${parts.minute}:${parts.second}`;
}

export const hourLabel = (h: number) => `${h}h`;

const listBR = new Intl.ListFormat("pt-BR", { type: "conjunction" });

/** "18h, 20h e 21h". */
export const hoursText = (hours: number[]): string => listBR.format(hours.map(hourLabel));

/** Resumo pessoal do dia: "Você marcou 3 horários: 18h, 20h e 21h." */
export function mySummary(hours: number[], past = false): string {
  if (!hours.length) return past ? "Você não marcou nenhum horário." : "Você ainda não marcou nenhum horário.";
  return `Você marcou ${hours.length} ${hours.length === 1 ? "horário" : "horários"}: ${hoursText(hours)}.`;
}

/** O que falta para o horário valer um lobby. Fala de interessados, nunca de vagas. */
export function interestText(count: number): string {
  const left = AGENDA.minPlayers - count;
  if (count === 0) return "Ninguém marcou";
  if (left <= 0) return "Mínimo atingido";
  return left === 1 ? "Falta 1 pessoa" : `Faltam ${left} pessoas`;
}

type SlotState = { count: number; open: boolean; lobby: { status: string } | null };

/** Bateu o mínimo, ainda não começou e ninguém abriu o lobby: falta o organizador. */
export const needsLobby = (h: SlotState): boolean =>
  h.open && h.count >= AGENDA.minPlayers && (!h.lobby || h.lobby.status === "finished");

type BoardSlot = SlotState & { hour: number; lobby: { status: string; players: number; maxPlayers: number; waiting: number } | null };

/** Horário aberto, sem lobby e a até 3 pessoas do mínimo: o próximo com chance de virar mix. */
const NEAR = 3;

/**
 * O dia visto por quem organiza, separado pelo que cada horário pede:
 * abrir lobby (`toOpen`), acompanhar o que já abriu (`lobbies`) ou esperar mais
 * um pouco (`almost`, do mais perto para o mais longe). Só lê, não decide nada.
 */
export function organizerBoard<T extends BoardSlot>(hours: T[]) {
  const lobbies = hours.filter((h) => h.lobby && h.lobby.status !== "finished");
  const count = (test: (l: NonNullable<T["lobby"]>) => boolean) => lobbies.filter((h) => h.lobby && test(h.lobby)).length;
  return {
    toOpen: hours.filter(needsLobby),
    lobbies,
    almost: hours
      .filter((h) => h.open && !h.lobby && h.count < AGENDA.minPlayers && h.count >= AGENDA.minPlayers - NEAR)
      .sort((a, b) => b.count - a.count || a.hour - b.hour),
    /** Lobbies em que ainda dá para entrar direto, e os que já encheram e ainda não começaram. */
    withRoom: count((l) => l.status === "open" && l.players < l.maxPlayers),
    full: count((l) => l.status === "full" || (l.status === "open" && l.players >= l.maxPlayers)),
    waiting: lobbies.reduce((n, h) => n + (h.lobby?.waiting ?? 0), 0),
  };
}

export type HourFilter = "todos" | "meus" | "prontos";

const FILTER: Record<HourFilter, (h: { count: number; iVoted: boolean }) => boolean> = {
  todos: () => true,
  meus: (h) => h.iVoted,
  prontos: (h) => h.count >= AGENDA.minPlayers,
};

/** Quais horários aparecem na lista e em que ordem. Só muda a vista: a contagem é a mesma. */
export function viewHours<T extends { hour: number; count: number; iVoted: boolean }>(hours: T[], filter: HourFilter, popularFirst = false): T[] {
  const shown = hours.filter(FILTER[filter]);
  return popularFirst ? shown.sort((a, b) => b.count - a.count || a.hour - b.hour) : shown;
}

const weekdayBR = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "UTC" });

/** "hoje", "amanhã", "ontem" ou "terça-feira, 16/12". */
export function dayLabel(day: string, now: Date = new Date()): string {
  const today = brNow(now).day;
  if (day === today) return "hoje";
  if (day === addDays(today, 1)) return "amanhã";
  if (day === addDays(today, -1)) return "ontem";
  return weekdayBR.format(new Date(`${day}T12:00:00Z`));
}

/** Texto para colar no grupo do WhatsApp com a parcial do dia e o link da agenda. */
export function shareText(day: string, counts: { hour: number; count: number }[], url: string, now: Date = new Date()): string {
  const linhas = counts
    .filter((c) => c.count > 0)
    .map((c) => `${hourLabel(c.hour)}: ${c.count}/${AGENDA.minPlayers}${c.count >= AGENDA.minPlayers ? " ✅" : ""}`);
  return [
    `🎮 Mix ${dayLabel(day, now)} na Resenha`,
    ...(linhas.length ? linhas : ["Ninguém marcou ainda, seja o primeiro!"]),
    "",
    `Marca seus horários aqui: ${url}`,
  ].join("\n");
}
