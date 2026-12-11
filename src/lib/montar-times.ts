/**
 * Montar times rápido: sem lobby e sem gravar nada. Usa o mesmo
 * balanceamento do lobby e gera o texto para colar no grupo do WhatsApp.
 */
import { balanceTeams, displayRating, type Skill } from "./balance";

export type Pessoa = Skill & { nickname: string };
export type Sorteio = { a: Pessoa[]; b: Pessoa[]; winA: number };

export const MIN_JOGADORES = 4;
export const MAX_JOGADORES = 10;

export function podeSortear(n: number): boolean {
  return n >= MIN_JOGADORES && n <= MAX_JOGADORES && n % 2 === 0;
}

export function sortear(
  pessoas: Pessoa[],
  random: () => number = Math.random,
): Sorteio {
  if (!podeSortear(pessoas.length))
    throw new Error("Escolha 4, 6, 8 ou 10 jogadores.");
  const byId = new Map(pessoas.map((p) => [p.id, p]));
  const split = balanceTeams(pessoas, { random });
  const ordena = (ids: string[]) =>
    ids
      .map((id) => byId.get(id)!)
      .sort(
        (x, y) =>
          displayRating(y.mu, y.sigma) - displayRating(x.mu, x.sigma) ||
          x.nickname.localeCompare(y.nickname),
      );
  return { a: ordena(split.teamA), b: ordena(split.teamB), winA: split.winA };
}

/** Texto pronto para o WhatsApp (negrito com *asteriscos*). */
export function textoWhatsApp(s: Sorteio, link?: string): string {
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const linhas = [
    "*Times da Resenha*",
    "",
    `*Time A* (${pct(s.winA)})`,
    ...s.a.map((p) => `• ${p.nickname}`),
    "",
    `*Time B* (${pct(1 - s.winA)})`,
    ...s.b.map((p) => `• ${p.nickname}`),
  ];
  if (link) linhas.push("", link);
  return linhas.join("\n");
}

export function linkWhatsApp(texto: string): string {
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}
