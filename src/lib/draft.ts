/**
 * Draft dos capitães (regras puras, sem banco).
 * Par ou ímpar: cada capitão escolhe 1 a 5 em segredo; soma par = vence quem
 * ficou com "par". O vencedor escolhe primeiro e os dois alternam.
 */
import type { Team } from "./veto";

export const DRAFT_NUMBERS = [1, 2, 3, 4, 5] as const;

export const other = (t: Team): Team => (t === "A" ? "B" : "A");

export function validNumber(n: unknown): n is number {
  return Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 5;
}

/** Quem ganha o par ou ímpar. */
export function parityWinner(numberA: number, numberB: number, evenTeam: Team): Team {
  return (numberA + numberB) % 2 === 0 ? evenTeam : other(evenTeam);
}

/** De quem é a vez depois de `picksDone` escolhas (alternado, começa pelo vencedor). */
export function pickTurn(firstPick: Team, picksDone: number): Team {
  return picksDone % 2 === 0 ? firstPick : other(firstPick);
}
