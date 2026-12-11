/**
 * Rivalidades e parcerias: contra quem um jogador mais ganha e perde, e com
 * quem joga melhor. Só usa o resultado das partidas (não precisa de demo).
 */
export type Partida = {
  matchId: string;
  winner: "A" | "B";
  jogadores: { playerId: string; team: "A" | "B" }[];
};

export type Confronto = { playerId: string; jogos: number; v: number; d: number };

export const MIN_JOGOS_RIVAL = 2;

function soma(m: Map<string, Confronto>, id: string, venceu: boolean) {
  const c = m.get(id) ?? { playerId: id, jogos: 0, v: 0, d: 0 };
  c.jogos++;
  if (venceu) c.v++;
  else c.d++;
  m.set(id, c);
}

export function confrontos(eu: string, partidas: Partida[]) {
  const contra = new Map<string, Confronto>();
  const com = new Map<string, Confronto>();
  for (const p of partidas) {
    const meu = p.jogadores.find((j) => j.playerId === eu);
    if (!meu) continue;
    const venci = meu.team === p.winner;
    for (const j of p.jogadores) {
      if (j.playerId === eu) continue;
      soma(j.team === meu.team ? com : contra, j.playerId, venci);
    }
  }
  return { contra: [...contra.values()], com: [...com.values()] };
}

const taxa = (c: Confronto) => c.v / c.jogos;

/**
 * Freguês: quem eu mais venço (saldo, depois %). Algoz: quem mais me vence.
 * Melhor dupla: maior % de vitória jogando junto. Exige `min` jogos.
 */
export function resumo(eu: string, partidas: Partida[], min = MIN_JOGOS_RIVAL) {
  const { contra, com } = confrontos(eu, partidas);
  const ok = (c: Confronto) => c.jogos >= min;
  const saldo = (c: Confronto) => c.v - c.d;
  const fregueses = contra
    .filter((c) => ok(c) && saldo(c) > 0)
    .sort((a, b) => saldo(b) - saldo(a) || taxa(b) - taxa(a) || b.jogos - a.jogos);
  const algozes = contra
    .filter((c) => ok(c) && saldo(c) < 0)
    .sort((a, b) => saldo(a) - saldo(b) || taxa(a) - taxa(b) || b.jogos - a.jogos);
  const duplas = com
    .filter(ok)
    .sort((a, b) => taxa(b) - taxa(a) || b.jogos - a.jogos);
  return {
    fregueses: fregueses.slice(0, 5),
    algozes: algozes.slice(0, 5),
    melhoresDuplas: duplas.filter((c) => c.v > c.d).slice(0, 5),
    pioresDuplas: [...duplas].reverse().filter((c) => c.d > c.v).slice(0, 5),
  };
}
