/**
 * Conquistas (medalhas) do jogador. São calculadas na hora a partir do
 * histórico de partidas, então valem retroativamente e somem junto com os
 * dados de teste quando o admin os apaga.
 *
 * SUPOSIÇÃO (revisar com o Gui): lista, nomes e limites abaixo.
 */
import type { Team } from "./veto";

export type PlayerMatch = {
  matchId: string;
  finishedAt: Date;
  team: Team;
  winner: Team;
  /** Chance de vitória do time A prevista no balanceamento (0 a 1). */
  predictedWinA: number | null;
  wasCaptain: boolean;
  /** Placar de cada mapa do ponto de vista do jogador. */
  maps: { own: number; opp: number }[];
  /** Stats do servidor (MatchZy) somadas nos mapas; nulo se não chegaram. */
  stats: { kills: number; aces: number; mvps: number } | null;
  /** Fez mais abates que todo mundo na partida (empate desempata pelo dano). */
  topFragger: boolean;
};

export type SeasonFinish = {
  seasonName: string;
  endedAt: Date;
  position: number;
};

export type Achievement = {
  code: string;
  title: string;
  description: string;
  icon: string;
  /** Quando conquistou pela primeira vez; nulo se ainda não. */
  earnedAt: Date | null;
  /** Quantas vezes (para as que se repetem). */
  count: number;
  /** Progresso das conquistas por quantidade: [atual, meta]. */
  progress?: [number, number];
};

type Def = {
  code: string;
  title: string;
  description: string;
  icon: string;
  goal?: number;
  repeat?: boolean;
};

export const ZEBRA_MAX_CHANCE = 0.4;
export const ROLLOVER_DIFF = 10;

export const ACHIEVEMENTS: Def[] = [
  { code: "estreia", title: "Estreia", description: "Jogou a primeira partida na Resenha.", icon: "🎟️" },
  { code: "primeira-vitoria", title: "Primeira vitória", description: "Venceu a primeira partida.", icon: "🏅" },
  { code: "em-chamas", title: "Em chamas", description: "3 vitórias seguidas.", icon: "🔥", goal: 3 },
  { code: "imparavel", title: "Imparável", description: "5 vitórias seguidas.", icon: "⚡", goal: 5 },
  { code: "zebra", title: "Zebra", description: `Venceu com menos de ${ZEBRA_MAX_CHANCE * 100}% de chance prevista.`, icon: "🦓", repeat: true },
  { code: "capitao", title: "Capitão vitorioso", description: "Venceu uma partida como capitão.", icon: "🫡", repeat: true },
  { code: "atropelo", title: "Atropelo", description: `Venceu um mapa por ${ROLLOVER_DIFF} rounds ou mais de diferença.`, icon: "🚜", repeat: true },
  { code: "mvp", title: "MVP da partida", description: "Mais abates da partida (precisa das stats do servidor).", icon: "⭐", repeat: true },
  { code: "ace", title: "Ace", description: "Matou os 5 adversários em um round.", icon: "🎯", repeat: true },
  { code: "frequente", title: "Figurinha carimbada", description: "10 partidas jogadas.", icon: "📅", goal: 10 },
  { code: "veterano", title: "Veterano", description: "50 partidas jogadas.", icon: "🎖️", goal: 50 },
  { code: "podio", title: "Pódio", description: "Terminou uma temporada entre os 3 primeiros.", icon: "🥉", repeat: true },
  { code: "campeao", title: "Campeão da temporada", description: "Terminou uma temporada em 1º lugar.", icon: "🏆", repeat: true },
];

/** Calcula todas as conquistas (ganhas ou não) a partir do histórico. */
export function computeAchievements(
  matchesIn: PlayerMatch[],
  seasons: SeasonFinish[] = [],
): Achievement[] {
  const matches = [...matchesIn].sort(
    (a, b) => a.finishedAt.getTime() - b.finishedAt.getTime(),
  );
  const first = new Map<string, Date>();
  const count = new Map<string, number>();
  const hit = (code: string, at: Date, times = 1) => {
    if (times <= 0) return;
    if (!first.has(code)) first.set(code, at);
    count.set(code, (count.get(code) ?? 0) + times);
  };

  let streak = 0;
  let bestStreak = 0;
  matches.forEach((m, i) => {
    const at = m.finishedAt;
    const won = m.team === m.winner;
    if (i === 0) hit("estreia", at);
    if (i + 1 === 10) hit("frequente", at);
    if (i + 1 === 50) hit("veterano", at);
    if (won) {
      hit("primeira-vitoria", at);
      streak++;
      bestStreak = Math.max(bestStreak, streak);
      if (streak === 3) hit("em-chamas", at);
      if (streak === 5) hit("imparavel", at);
      if (m.predictedWinA !== null) {
        const mine = m.team === "A" ? m.predictedWinA : 1 - m.predictedWinA;
        if (mine < ZEBRA_MAX_CHANCE) hit("zebra", at);
      }
      if (m.wasCaptain) hit("capitao", at);
      hit(
        "atropelo",
        at,
        m.maps.filter((x) => x.own - x.opp >= ROLLOVER_DIFF).length,
      );
    } else streak = 0;
    if (m.topFragger) hit("mvp", at);
    if (m.stats) hit("ace", at, m.stats.aces);
  });
  for (const s of [...seasons].sort((a, b) => a.endedAt.getTime() - b.endedAt.getTime())) {
    if (s.position <= 3) hit("podio", s.endedAt);
    if (s.position === 1) hit("campeao", s.endedAt);
  }
  // "primeira-vitoria", "em-chamas" etc. contam só uma vez.
  for (const d of ACHIEVEMENTS)
    if (!d.repeat && count.has(d.code)) count.set(d.code, 1);

  const progressOf = (d: Def): [number, number] | undefined => {
    if (!d.goal) return undefined;
    const cur = d.code === "em-chamas" || d.code === "imparavel" ? bestStreak : matches.length;
    return [Math.min(cur, d.goal), d.goal];
  };
  return ACHIEVEMENTS.map((d) => ({
    code: d.code,
    title: d.title,
    description: d.description,
    icon: d.icon,
    earnedAt: first.get(d.code) ?? null,
    count: count.get(d.code) ?? 0,
    progress: progressOf(d),
  }));
}
