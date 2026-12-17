/**
 * Funções preferidas no CS2 (declaradas pelo próprio jogador).
 *
 * São preferências, não habilidade comprovada: servem de apoio visual para os
 * capitães e nunca bloqueiam escolha nem mexem no balanceamento.
 * A ordem aqui é a ordem mostrada no site. As chaves batem com o enum
 * `cs_role` do banco (migração 0027).
 */
import { z } from "zod";

export const CS_ROLES = [
  { key: "awper", label: "AWPer", short: "AWP", description: "Especialista em AWP." },
  { key: "entry", label: "Entry Fragger", short: "Entry", description: "Inicia as entradas e abre espaço." },
  { key: "support", label: "Support", short: "Sup", description: "Suporte tático e uso de utilitárias." },
  { key: "lurker", label: "Lurker", short: "Lurk", description: "Posições alternativas, flancos e controle de mapa." },
  { key: "igl", label: "IGL", short: "IGL", description: "Faz as chamadas e lidera a estratégia." },
  { key: "rifler", label: "Rifler", short: "Rifle", description: "Foco na utilização de rifles." },
  { key: "anchor", label: "Anchor", short: "Anchor", description: "Segura posições defensivas." },
] as const;

export type CsRole = (typeof CS_ROLES)[number]["key"];
export const CS_ROLE_KEYS = CS_ROLES.map((r) => r.key) as [CsRole, ...CsRole[]];

const byKey = new Map<string, (typeof CS_ROLES)[number]>(CS_ROLES.map((r) => [r.key, r]));

export function roleLabel(key: CsRole | null | undefined): string | null {
  return key ? (byKey.get(key)?.label ?? null) : null;
}

export type PlayerRoles = { main: CsRole | null; alt: CsRole | null };

/** "AWPer / Support", "AWPer" ou null se o jogador ainda não escolheu. */
export function rolesText(r: PlayerRoles): string | null {
  const main = roleLabel(r.main);
  if (!main) return null;
  const alt = roleLabel(r.alt);
  return alt ? `${main} / ${alt}` : main;
}

/**
 * Formulário "Minhas funções". Campo vazio = sem função. A secundária precisa
 * de uma principal e não pode repetir a principal (o banco também confere).
 */
export const csRolesSchema = z
  .object({
    main: z.union([z.literal(""), z.enum(CS_ROLE_KEYS)]).default(""),
    alt: z.union([z.literal(""), z.enum(CS_ROLE_KEYS)]).default(""),
  })
  .transform((v) => ({ main: v.main || null, alt: v.alt || null }) as PlayerRoles)
  .refine((v) => v.main || !v.alt, { message: "Escolha a função principal antes da secundária.", path: ["alt"] })
  .refine((v) => !v.main || v.main !== v.alt, { message: "A secundária precisa ser diferente da principal.", path: ["alt"] });

/**
 * Quantos jogadores declararam cada função como PRINCIPAL, na ordem da lista.
 * Só conta quem escolheu; serve para o capitão ver a composição do time.
 */
export function roleComposition(players: PlayerRoles[]): { key: CsRole; label: string; count: number }[] {
  const counts = new Map<CsRole, number>();
  for (const p of players) if (p.main) counts.set(p.main, (counts.get(p.main) ?? 0) + 1);
  return CS_ROLES.filter((r) => counts.has(r.key)).map((r) => ({
    key: r.key,
    label: r.label,
    count: counts.get(r.key)!,
  }));
}
