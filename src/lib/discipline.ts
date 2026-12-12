/**
 * Check-in de presença: regras sem banco, testáveis isoladamente. As faltas
 * não geram mais advertência/suspensão: tiram pontos do Nível de
 * Comprometimento (commitment.ts).
 */

export type DisciplineSettings = {
  checkinWindowMinutes: number;
  checkinLeadMinutes: number;
};

/** Padrão da comunidade. */
export const DEFAULT_SETTINGS: DisciplineSettings = {
  checkinWindowMinutes: 5,
  checkinLeadMinutes: 15,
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

export const reasonLabel = {
  no_show: "Não confirmou presença no check-in",
  abandon: "Abandonou a partida",
  behavior: "Comportamento",
  other: "Outro motivo",
} as const;

export const STRIKE_REASONS = ["no_show", "abandon"] as const;
