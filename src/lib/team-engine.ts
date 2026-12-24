/**
 * Competitive Team Engine: o motor do RESENHA DRAFT (regras puras, sem banco).
 *
 * Junta duas coisas:
 * - Equilíbrio: a chance de vitória do OpenSkill (winChance), a mesma do
 *   balanceamento e da página da partida. K/D, ADR e Rating não entram na
 *   conta: o Rating já ajusta o OpenSkill no fim de cada partida.
 * - Composição: quantas funções-chave o time cobre, cada jogador em uma só.
 *
 * O equilíbrio manda. A composição só decide entre opções que ficam a até
 * uma margem (em chance de vitória) da mais equilibrada.
 *
 * Limitações: função é preferência declarada, não habilidade comprovada; e a
 * chance de vitória é uma estimativa, fraca enquanto houver poucas partidas.
 */
import { allSplits, winChance, type Skill, type Split } from "./balance";
import { roleLabel, type CsRole, type PlayerRoles } from "./cs-roles";
import { other } from "./draft";
import { MIN_MATCHES_FOR_AVERAGES } from "./stats";
import type { Team } from "./veto";

export type EnginePlayer = Skill & {
  roles: PlayerRoles;
  /** Partidas válidas; poucas = aviso de "poucos dados". */
  played: number;
};

/** Funções que um time quer cobrir. Rifler e Anchor completam, sem alerta. */
export const KEY_ROLES = ["awper", "entry", "support", "igl", "lurker"] as const satisfies readonly CsRole[];

/** Escolhas a até 2 pontos da mais equilibrada contam como empate no equilíbrio. */
export const PICK_MARGIN = 0.02;
/** Margem do modo Balanceado: a mesma tolerância do balanceTeams. */
export const SPLIT_MARGIN = 0.01;

const EPS = 1e-9;

// ---------- Composição ----------

export type RoleFit = {
  /** Função que cada jogador ocupa (principal ou secundária). Sem função: fora do mapa. */
  assigned: Map<string, CsRole>;
  covered: CsRole[];
  missing: CsRole[];
  /** AWPers além do primeiro, que não têm outra função para ocupar. */
  extraAwpers: number;
  /** Jogadores que não informaram função. */
  unknown: number;
  /** Funções-chave cobertas menos o excesso de AWPer. */
  score: number;
};

/**
 * Melhor encaixe do time: testa principal ou secundária para cada um (no
 * máximo 32 combinações) e fica com o de maior score; no empate, com o que
 * usa mais funções principais.
 */
export function fitRoles(players: Pick<EnginePlayer, "id" | "roles">[]): RoleFit {
  const known = players.filter((p) => p.roles.main);
  let best: { roles: CsRole[]; score: number; alts: number } | null = null;
  const walk = (roles: CsRole[], alts: number) => {
    const p = known[roles.length];
    if (p) {
      walk([...roles, p.roles.main!], alts);
      if (p.roles.alt) walk([...roles, p.roles.alt], alts + 1);
      return;
    }
    const score = KEY_ROLES.filter((r) => roles.includes(r)).length - extraOf(roles);
    if (!best || score > best.score || (score === best.score && alts < best.alts)) best = { roles, score, alts };
  };
  walk([], 0);
  const { roles, score } = best!;
  return {
    assigned: new Map(known.map((p, i) => [p.id, roles[i]])),
    covered: KEY_ROLES.filter((r) => roles.includes(r)),
    missing: KEY_ROLES.filter((r) => !roles.includes(r)),
    extraAwpers: extraOf(roles),
    unknown: players.length - known.length,
    score,
  };
}

function extraOf(roles: CsRole[]): number {
  return Math.max(0, roles.filter((r) => r === "awper").length - 1);
}

export type TeamAlert = { kind: "excess" | "missing" | "unknown"; text: string };

/**
 * Alertas do time. "Falta" só quando o time está completo e todos informaram
 * função; sem isso não dá para afirmar, e o texto diz o que não se sabe.
 */
export function teamAlerts(fit: RoleFit, picked: number, size = 5): TeamAlert[] {
  const alerts: TeamAlert[] = [];
  if (fit.extraAwpers)
    alerts.push({ kind: "excess", text: `${fit.extraAwpers + 1} AWPers sem outra função para ocupar` });
  if (picked < size || !fit.missing.length) return alerts;
  const names = list(fit.missing.map((r) => roleLabel(r)!));
  alerts.push(
    fit.unknown
      ? { kind: "unknown", text: `${names}: não informado (${fit.unknown} sem função)` }
      : { kind: "missing", text: `Sem ${names}` },
  );
  return alerts;
}

function list(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
}

// ---------- Draft: impacto de cada escolha ----------

export type DraftState = {
  /** Times como estão agora, com os capitães. */
  teams: Record<Team, EnginePlayer[]>;
  available: EnginePlayer[];
  /** De quem é a vez. */
  turn: Team;
};

/**
 * Chance prevista do time A no fim do draft, supondo que os dois capitães
 * sigam pegando o mais forte disponível. Comparar times pela metade não
 * serviria: com tamanhos diferentes a chance não quer dizer nada.
 */
export function projectWinA({ teams, available, turn }: DraftState): number {
  const end = { A: [...teams.A], B: [...teams.B] };
  let side = turn;
  for (const p of [...available].sort((x, y) => y.mu - x.mu || (x.id < y.id ? -1 : 1))) {
    end[side].push(p);
    side = other(side);
  }
  return winChance(end.A, end.B);
}

export type PickImpact = {
  playerId: string;
  /** Chance prevista (0 a 1) do time que escolhe, no fim do draft. */
  win: number;
  /** Distância de 50%: quanto menor, mais equilibrado. */
  gap: number;
  /** Funções-chave que o time passa a cobrir com esta escolha. */
  newRoles: CsRole[];
  /** Quanto o score de composição do time muda. */
  fitGain: number;
  fit: RoleFit;
  lowData: boolean;
  reason: string;
};

/** Todos os disponíveis, da melhor escolha para a pior, do ponto de vista de quem escolhe. */
export function rankPicks(state: DraftState): PickImpact[] {
  const { teams, available, turn } = state;
  const now = fitRoles(teams[turn]);
  const impacts = available.map((p) => {
    const mine = [...teams[turn], p];
    const winA = projectWinA({
      teams: { ...teams, [turn]: mine },
      available: available.filter((x) => x.id !== p.id),
      turn: other(turn),
    });
    const win = turn === "A" ? winA : 1 - winA;
    const fit = fitRoles(mine);
    const impact = {
      playerId: p.id,
      win,
      gap: Math.abs(win - 0.5),
      newRoles: fit.covered.filter((r) => !now.covered.includes(r)),
      fitGain: fit.score - now.score,
      fit,
      lowData: p.played < MIN_MATCHES_FOR_AVERAGES,
    };
    return { ...impact, reason: reasonOf(impact, p, now) };
  });
  const limit = Math.min(...impacts.map((i) => i.gap)) + PICK_MARGIN + EPS;
  const near = (i: PickImpact) => (i.gap <= limit ? 0 : 1);
  return impacts.sort(
    (a, b) =>
      near(a) - near(b) ||
      (near(a) === 0 ? b.fitGain - a.fitGain : 0) ||
      a.gap - b.gap ||
      (a.playerId < b.playerId ? -1 : 1),
  );
}

/** As melhores escolhas para o capitão da vez. Ajuda, nunca bloqueio. */
export function recommendPicks(state: DraftState, limit = 3): PickImpact[] {
  return rankPicks(state).slice(0, limit);
}

function reasonOf(i: Omit<PickImpact, "reason">, p: EnginePlayer, now: RoleFit): string {
  const role = i.newRoles.length
    ? `Seu time passa a cobrir ${list(i.newRoles.map((r) => roleLabel(r)!))}.`
    : i.fit.extraAwpers > now.extraAwpers
      ? "Seu time ficaria com AWPer sobrando."
      : p.roles.main
        ? "Não acrescenta função nova ao seu time."
        : "Não informou função.";
  const mine = Math.round(i.win * 100);
  const data = i.lowData ? " Poucos dados: menos de 3 partidas." : "";
  return `${role} Final previsto: ${mine}% a ${100 - mine}%.${data}`;
}

// ---------- Modo Balanceado ----------

/**
 * Divisão equilibrada com a composição como desempate: entre as divisões a
 * até SPLIT_MARGIN da mais equilibrada, fica com a que cobre mais funções nos
 * dois times (e, no empate, com os times mais parecidos). Sorteia o que sobra
 * e qual lado vira A. `exclude`: time A ou B da divisão atual, para "Sortear
 * de novo" não repetir os mesmos times.
 */
export function balanceWithRoles(
  players: EnginePlayer[],
  opts: { apart?: readonly [string, string]; exclude?: readonly string[]; random?: () => number } = {},
): Split {
  const { apart, exclude, random = Math.random } = opts;
  const byId = new Map(players.map((p) => [p.id, p]));
  const same = (team: string[]) => !!exclude && team.length === exclude.length && team.every((id) => exclude.includes(id));
  const splits = allSplits(players).filter(
    (s) =>
      (!apart || s.teamA.includes(apart[0]) !== s.teamA.includes(apart[1])) && !same(s.teamA) && !same(s.teamB),
  );
  if (!splits.length) throw new Error("Nenhuma divisão possível com essas regras.");
  const gap = (s: Split) => Math.abs(s.winA - 0.5);
  const limit = Math.min(...splits.map(gap)) + SPLIT_MARGIN + EPS;
  const scored = splits
    .filter((s) => gap(s) <= limit)
    .map((s) => {
      const [a, b] = [s.teamA, s.teamB].map((t) => fitRoles(t.map((id) => byId.get(id)!)).score);
      return { s, total: a + b, diff: Math.abs(a - b) };
    });
  const total = Math.max(...scored.map((x) => x.total));
  const top = scored.filter((x) => x.total === total);
  const diff = Math.min(...top.map((x) => x.diff));
  const final = top.filter((x) => x.diff === diff);
  const { s } = final[Math.floor(random() * final.length)] ?? final[0];
  return random() < 0.5 ? { teamA: s.teamB, teamB: s.teamA, winA: 1 - s.winA } : s;
}
