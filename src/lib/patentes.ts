/**
 * Patentes: uma camada visual em cima da nota OpenSkill (μ − 3σ), para a
 * galera ver a evolução em "pontos" e degraus, sem mudar o cálculo da nota.
 *
 * - Pontos = nota × 20 (mínimo 0). Ganhar quase sempre dá pontos; perder
 *   tira. Como a incerteza cai a cada partida, no começo até derrota pode
 *   render alguns pontos.
 * - 8 patentes × 3 divisões (I, II, III) de 25 pontos cada: 0 a 599.
 * - Topo (Marechal): os 3 melhores do ranking que chegaram a Brigadeiro III.
 * - Calibração: até completar 5 partidas a patente fica escondida.
 */
import { displayRating } from "./balance";

/**
 * Patentes escondidas do site por decisão do Gui (21/12): por enquanto só o RP.
 * A conta continua aqui; para voltar a mostrar, troque para true.
 */
export const PATENTES_VISIVEIS = false;

export const PONTOS_POR_NOTA = 20;
export const PONTOS_POR_DIVISAO = 25;
export const PARTIDAS_CALIBRACAO = 5;
export const VAGAS_TOPO = 3;

export const PATENTES = [
  "Recruta",
  "Soldado",
  "Cabo",
  "Sargento",
  "Tenente",
  "Major",
  "Coronel",
  "Brigadeiro",
] as const;
export const TOPO = "Marechal";
const DIVISOES = ["I", "II", "III"] as const;

/** Pontos a partir de onde começa a última divisão (Brigadeiro III). */
export const PONTOS_ULTIMA_DIVISAO =
  (PATENTES.length * DIVISOES.length - 1) * PONTOS_POR_DIVISAO;

/** `desconto`: Rating tirado pelo Nível de Comprometimento (0 = nenhum). */
export function pontos(mu: number, sigma: number, desconto = 0): number {
  return Math.max(0, Math.round((displayRating(mu, sigma) - desconto) * PONTOS_POR_NOTA));
}

/** Variação de pontos numa partida (nota antes e depois). */
export function variacaoPontos(
  antes: { mu: number; sigma: number },
  depois: { mu: number; sigma: number },
): number {
  return pontos(depois.mu, depois.sigma) - pontos(antes.mu, antes.sigma);
}

export type Patente =
  | { kind: "calibrando"; jogadas: number; faltam: number }
  | {
      kind: "patente";
      /** 0 a 7 (Recruta a Brigadeiro); 8 = topo. */
      nivel: number;
      nome: string;
      divisao: (typeof DIVISOES)[number] | null;
      pontos: number;
      /** Pontos que faltam para a próxima divisão (null no fim da escada). */
      proxima: number | null;
    };

/**
 * Patente de um jogador. `posicaoRanking` (1 = primeiro) só importa para o
 * topo; passe null quando não souber.
 */
export function patente(
  p: { mu: number; sigma: number; jogadas: number; desconto?: number },
  posicaoRanking: number | null = null,
): Patente {
  if (p.jogadas < PARTIDAS_CALIBRACAO)
    return {
      kind: "calibrando",
      jogadas: p.jogadas,
      faltam: PARTIDAS_CALIBRACAO - p.jogadas,
    };
  const pts = pontos(p.mu, p.sigma, p.desconto ?? 0);
  const ultima = PATENTES.length * DIVISOES.length - 1;
  const degrau = Math.min(ultima, Math.floor(pts / PONTOS_POR_DIVISAO));
  if (
    degrau === ultima &&
    posicaoRanking !== null &&
    posicaoRanking >= 1 &&
    posicaoRanking <= VAGAS_TOPO
  )
    return {
      kind: "patente",
      nivel: PATENTES.length,
      nome: TOPO,
      divisao: null,
      pontos: pts,
      proxima: null,
    };
  return {
    kind: "patente",
    nivel: Math.floor(degrau / DIVISOES.length),
    nome: PATENTES[Math.floor(degrau / DIVISOES.length)],
    divisao: DIVISOES[degrau % DIVISOES.length],
    pontos: pts,
    proxima: degrau === ultima ? null : (degrau + 1) * PONTOS_POR_DIVISAO - pts,
  };
}

export function nomePatente(p: Patente): string {
  if (p.kind === "calibrando")
    return `Calibrando ${PARTIDAS_CALIBRACAO - p.faltam}/${PARTIDAS_CALIBRACAO}`;
  return p.divisao ? `${p.nome} ${p.divisao}` : p.nome;
}

/** A escada inteira, para a página que explica as patentes. */
export function escada(): { nome: string; de: number; ate: number | null }[] {
  const out: { nome: string; de: number; ate: number | null }[] = [];
  PATENTES.forEach((nome, i) =>
    DIVISOES.forEach((d, j) => {
      const de = (i * DIVISOES.length + j) * PONTOS_POR_DIVISAO;
      const ultimo = i === PATENTES.length - 1 && j === DIVISOES.length - 1;
      out.push({ nome: `${nome} ${d}`, de, ate: ultimo ? null : de + PONTOS_POR_DIVISAO - 1 });
    }),
  );
  return out;
}
