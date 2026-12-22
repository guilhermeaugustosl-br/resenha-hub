/**
 * Faixas do Rating da partida (base do HLTV 1.0 + dano, assistências e MVPs de round; 1,00 = média),
 * no estilo da FACEIT. Decisão do Gui em 21/12.
 */
export type FaixaRating = {
  key: "ruim" | "ok" | "bom" | "alto";
  nome: string;
  intervalo: string;
  /** Classes de cor do número, do fundo e da barrinha. */
  texto: string;
  fundo: string;
  barra: string;
  estrela: boolean;
};

export const RATING_EXPLICACAO = "Estatística de desempenho baseada no impacto na partida. 1,00 é a média.";

const FAIXAS: FaixaRating[] = [
  { key: "ruim", nome: "Ruim", intervalo: "0 - 0,89", texto: "text-red-400", fundo: "bg-red-500/15", barra: "bg-red-500", estrela: false },
  { key: "ok", nome: "Ok", intervalo: "0,9 - 1,29", texto: "text-cream", fundo: "bg-zinc-800", barra: "bg-zinc-200", estrela: false },
  { key: "bom", nome: "Bom", intervalo: "1,3 - 1,79", texto: "text-emerald-400", fundo: "bg-emerald-500/15", barra: "bg-emerald-500", estrela: false },
  { key: "alto", nome: "Alto impacto", intervalo: "Acima de 1,8", texto: "text-orange-400", fundo: "bg-orange-500/15", barra: "bg-orange-500", estrela: true },
];

/** Faixa de um Rating já arredondado em 2 casas (como aparece na tela). */
export function faixaRating(v: number): FaixaRating {
  const r = Math.round(v * 100) / 100;
  if (r >= 1.8) return FAIXAS[3];
  if (r >= 1.3) return FAIXAS[2];
  if (r >= 0.9) return FAIXAS[1];
  return FAIXAS[0];
}
