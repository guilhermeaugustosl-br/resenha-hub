/**
 * "Arte" de cada mapa feita só com CSS (sem imagens oficiais do jogo):
 * duas cores que lembram o clima do mapa e um padrão diagonal por cima.
 */
const THEMES: Record<string, [string, string]> = {
  ancient: ["#2f4a2c", "#0f1a0e"],
  anubis: ["#7a5a2a", "#22180b"],
  dust2: ["#a5763a", "#2b1c0b"],
  inferno: ["#8a3b1f", "#220d06"],
  mirage: ["#b08a4a", "#2c2010"],
  nuke: ["#3c5664", "#0d1418"],
  overpass: ["#4f6a48", "#121a10"],
  train: ["#5a5246", "#16130f"],
  vertigo: ["#4b6f8c", "#0f1720"],
  cache: ["#5f6b3a", "#16190c"],
  office: ["#5b6a78", "#12171c"],
  italy: ["#9a5b33", "#24140a"],
};

export function mapBackground(name: string): string {
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^de/, "");
  const [a, b] = THEMES[key] ?? ["#4a3a24", "#15100a"];
  return [
    "repeating-linear-gradient(135deg, rgb(255 255 255 / 0.035) 0 2px, transparent 2px 10px)",
    `radial-gradient(120% 90% at 85% 10%, ${a}, transparent 70%)`,
    `linear-gradient(160deg, ${a}cc, ${b})`,
  ].join(", ");
}
