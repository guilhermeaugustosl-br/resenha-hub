/**
 * Regras do veto de mapas (puras, sem banco). O plano cresce com o pool
 * (7 mapas no começo, 10 com Cobblestone, Vertigo e Overpass em 14/12/2026).
 *
 * MD1: os capitães alternam banimentos até sobrar 1 mapa (pool - 1 bans);
 *      o que sobra é jogado e o lado sai na faca.
 * MD3: ban, ban, pick (o outro escolhe o lado), pick (o outro escolhe o lado),
 *      e bans alternados até sobrar 1; o que sobra é o mapa 3, lado na faca.
 * "S" é o time sorteado para começar; "O" é o outro.
 */
export type Team = "A" | "B";
export type Side = "CT" | "T";
export type Format = "bo1" | "bo3";
export type Kind = "ban" | "pick" | "side";
export type Step = { kind: Kind; team: Team };
export type Action = {
  step: number;
  team: Team;
  kind: Kind;
  mapId: string;
  side: Side | null;
};
export type PlayMap = {
  order: number;
  mapId: string;
  pickedBy: Team | null;
  teamAStartSide: Side | null;
};

/** Tamanho do pool usado quando ninguém informa outro (o plano clássico). */
export const POOL_SIZE = 7;

const other = (t: Team): Team => (t === "A" ? "B" : "A");

type PlanStep = { kind: Kind; who: "S" | "O" };

/** Bans alternados, começando por quem tem a vez. */
function bans(n: number, first: "S" | "O"): PlanStep[] {
  return Array.from({ length: Math.max(0, n) }, (_, i) => ({
    kind: "ban" as const,
    who: (i % 2 === 0) === (first === "S") ? "S" : "O",
  }));
}

function plan(format: Format, poolSize: number): PlanStep[] {
  if (format === "bo1") return bans(poolSize - 1, "S");
  return [
    { kind: "ban", who: "S" },
    { kind: "ban", who: "O" },
    { kind: "pick", who: "S" },
    { kind: "side", who: "O" },
    { kind: "pick", who: "O" },
    { kind: "side", who: "S" },
    // Sobram poolSize - 4 mapas; bans até ficar 1 (o mapa 3).
    ...bans(poolSize - 5, "S"),
  ];
}

export function vetoPlan(format: Format, starts: Team, poolSize = POOL_SIZE): Step[] {
  return plan(format, poolSize).map((s) => ({
    kind: s.kind,
    team: s.who === "S" ? starts : other(starts),
  }));
}

/** Quantos bans cada formato tem com esse pool (para os textos da tela). */
export function banCount(format: Format, poolSize: number): number {
  return plan(format, poolSize).filter((s) => s.kind === "ban").length;
}

export type VetoState = {
  plan: Step[];
  next: (Step & { index: number }) | null;
  /** Mapas ainda livres para banir ou escolher. */
  available: string[];
  banned: Map<string, Team>;
  picked: Map<string, Team>;
  /** Para a etapa "side": o mapa cujo lado está sendo escolhido. */
  sideFor: string | null;
  done: boolean;
  /** Mapas a jogar, na ordem (preenchido quando done). */
  maps: PlayMap[];
};

export function vetoState(
  format: Format,
  starts: Team,
  pool: string[],
  actions: Action[],
): VetoState {
  const plan = vetoPlan(format, starts, pool.length);
  const sorted = [...actions].sort((a, b) => a.step - b.step);
  const banned = new Map<string, Team>();
  const picked = new Map<string, Team>();
  const playMaps: PlayMap[] = [];
  for (const a of sorted) {
    if (a.kind === "ban") banned.set(a.mapId, a.team);
    if (a.kind === "pick") {
      picked.set(a.mapId, a.team);
      playMaps.push({
        order: playMaps.length + 1,
        mapId: a.mapId,
        pickedBy: a.team,
        teamAStartSide: null,
      });
    }
    if (a.kind === "side" && a.side) {
      const m = playMaps.find((p) => p.mapId === a.mapId);
      if (m)
        m.teamAStartSide =
          a.team === "A" ? a.side : a.side === "CT" ? "T" : "CT";
    }
  }
  const available = pool.filter((id) => !banned.has(id) && !picked.has(id));
  const index = sorted.length;
  const next = index < plan.length ? { ...plan[index], index } : null;
  const done = next === null;
  if (done && available.length === 1) {
    playMaps.push({
      order: playMaps.length + 1,
      mapId: available[0],
      pickedBy: null,
      teamAStartSide: null,
    });
  }
  const lastPick = [...sorted].reverse().find((a) => a.kind === "pick");
  return {
    plan,
    next,
    available,
    banned,
    picked,
    sideFor: next?.kind === "side" ? (lastPick?.mapId ?? null) : null,
    done,
    maps: done ? playMaps : [],
  };
}

export type Move = { mapId?: string; side?: Side };

/** Confere se a jogada vale agora. Devolve a ação a gravar ou um erro. */
export function applyMove(
  state: VetoState,
  team: Team,
  move: Move,
): { ok: true; action: Action } | { ok: false; error: string } {
  const step = state.next;
  if (!step) return { ok: false, error: "O veto já terminou." };
  if (step.team !== team)
    return { ok: false, error: "Não é a vez do seu time." };
  if (step.kind === "side") {
    if (move.side !== "CT" && move.side !== "T")
      return { ok: false, error: "Escolha CT ou TR." };
    if (!state.sideFor) return { ok: false, error: "Mapa não encontrado." };
    return {
      ok: true,
      action: {
        step: step.index,
        team,
        kind: "side",
        mapId: state.sideFor,
        side: move.side,
      },
    };
  }
  if (!move.mapId || !state.available.includes(move.mapId))
    return { ok: false, error: "Mapa indisponível." };
  return {
    ok: true,
    action: {
      step: step.index,
      team,
      kind: step.kind,
      mapId: move.mapId,
      side: null,
    },
  };
}

export const sideLabel: Record<Side, string> = { CT: "CT", T: "TR" };
export const kindVerb: Record<Kind, string> = {
  ban: "banir um mapa",
  pick: "escolher um mapa",
  side: "escolher o lado",
};

/** Sorteio: n mapas distintos do pool, em ordem aleatória (Fisher-Yates). Lado na faca. */
export function drawMaps(
  pool: string[],
  format: Format,
  randomInt: (max: number) => number,
): PlayMap[] {
  const n = format === "bo1" ? 1 : 3;
  if (pool.length < n) throw new Error("Pool de mapas pequeno demais.");
  const bag = [...pool];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag
    .slice(0, n)
    .map((mapId, i) => ({
      order: i + 1,
      mapId,
      pickedBy: null,
      teamAStartSide: null,
    }));
}

// ---------- Timer por jogada ----------

/** Opções do organizador para o timer (0 = desligado). */
export const TURN_SECONDS_OPTIONS = [0, 20, 30, 45, 60, 90] as const;
export const DEFAULT_TURN_SECONDS = 30;
/**
 * A primeira jogada ganha esse tempo a mais: os capitães acabaram de ver os
 * times e ainda estão abrindo a tela (e o organizador pode querer sortear).
 */
export const FIRST_TURN_BONUS_SECONDS = 60;

export function validTurnSeconds(n: number): boolean {
  return (TURN_SECONDS_OPTIONS as readonly number[]).includes(n);
}

/** Até quando vale a vez atual. null = sem timer (desligado ou sem início). */
export function turnDeadline(
  startedAt: Date | null,
  seconds: number,
  stepIndex: number,
): Date | null {
  if (!startedAt || seconds <= 0) return null;
  const total = seconds + (stepIndex === 0 ? FIRST_TURN_BONUS_SECONDS : 0);
  return new Date(startedAt.getTime() + total * 1000);
}

/** Jogada aleatória para quando o tempo do capitão acaba. */
export function randomMove(
  state: VetoState,
  randomInt: (max: number) => number,
): Move {
  const step = state.next;
  if (!step) return {};
  if (step.kind === "side") return { side: randomInt(2) === 0 ? "CT" : "T" };
  return { mapId: state.available[randomInt(state.available.length)] };
}

/**
 * Identifica a vez aberta: o começo dela muda a cada jogada e quando o veto
 * recomeça. Vai junto com a jogada para o servidor saber de qual vez ela é.
 */
export function turnId(startedAt: Date | null): number {
  return startedAt?.getTime() ?? 0;
}
