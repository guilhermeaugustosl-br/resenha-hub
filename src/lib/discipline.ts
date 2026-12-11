/**
 * Check-in de presença e escada de punições: regras sem banco, testáveis
 * isoladamente. As operações no banco ficam em discipline-db.ts.
 */

export type DisciplineSettings = {
  checkinWindowMinutes: number;
  checkinLeadMinutes: number;
  strikeWindowDays: number;
  ladderHours: number[];
};

/** Padrão da comunidade (SUPOSIÇÃO a revisar pelo Gui). */
export const DEFAULT_SETTINGS: DisciplineSettings = {
  checkinWindowMinutes: 5,
  checkinLeadMinutes: 15,
  strikeWindowDays: 30,
  ladderHours: [0, 24, 72, 168],
};

const MIN = 60_000;

/**
 * O check-in já pode começar? Lobby sem horário: assim que lota. Lobby com
 * horário: a partir de `lead` minutos antes do horário marcado.
 */
export function checkinIsOpen(now: Date, scheduledAt: Date | null, s: DisciplineSettings): boolean {
  if (!scheduledAt) return true;
  return now.getTime() >= scheduledAt.getTime() - s.checkinLeadMinutes * MIN;
}

/**
 * Prazo de quem entra no check-in agora: `window` minutos a partir de agora,
 * mas nunca antes do horário marcado + window (quem confirma cedo não perde nada).
 */
export function checkinDueAt(now: Date, scheduledAt: Date | null, s: DisciplineSettings): Date {
  const base = Math.max(now.getTime(), scheduledAt?.getTime() ?? 0);
  return new Date(base + s.checkinWindowMinutes * MIN);
}

export type LadderStep = { kind: "warning" } | { kind: "suspension"; hours: number };

/** Punição da próxima falta, dado quantas faltas válidas a pessoa já tem. */
export function nextPenalty(strikesBefore: number, ladderHours: number[]): LadderStep {
  const ladder = ladderHours.length ? ladderHours : DEFAULT_SETTINGS.ladderHours;
  const hours = ladder[Math.min(Math.max(strikesBefore, 0), ladder.length - 1)];
  return hours > 0 ? { kind: "suspension", hours } : { kind: "warning" };
}

/** Lê a escada digitada pelo admin ("0, 24, 72, 168"). null se inválida. */
export function parseLadder(text: string): number[] | null {
  const parts = text
    .split(/[,;\s]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 1 || parts.length > 10) return null;
  const nums = parts.map(Number);
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 24 * 365)) return null;
  // Não pode diminuir: a 3ª falta nunca pune menos que a 2ª.
  for (let i = 1; i < nums.length; i++) if (nums[i] < nums[i - 1]) return null;
  return nums;
}

/** "24 h", "3 dias", "1 semana"... para a escada e os avisos. */
export function hoursLabel(hours: number): string {
  if (hours <= 0) return "advertência";
  if (hours % 168 === 0) return hours === 168 ? "1 semana" : `${hours / 168} semanas`;
  if (hours % 24 === 0) return hours === 24 ? "1 dia" : `${hours / 24} dias`;
  return `${hours} h`;
}

export const reasonLabel = {
  no_show: "Não confirmou presença (no-show)",
  abandon: "Abandonou a partida",
  behavior: "Comportamento",
  other: "Outro motivo",
} as const;

export const STRIKE_REASONS = ["no_show", "abandon"] as const;
