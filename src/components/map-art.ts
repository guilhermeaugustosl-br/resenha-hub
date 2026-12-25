/**
 * Imagem de cada mapa. As fotos em /public/maps são capturas do jogo (repositório
 * público ghostcap-gaming/cs2-map-images), reduzidas para 800x450 em WebP (~40 KB).
 * Uso autorizado pelo Gui em 14/12/2026, que assumiu a questão dos direitos.
 * As mesmas em Full HD, para o fundo de /lobbies, estão em /public/maps/fundo (25/12/2026).
 * Mapa sem foto (ex.: um que saiu do pool) cai no fundo só de CSS:
 * duas cores que lembram o mapa e um padrão diagonal por cima.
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
  cobblestone: ["#6b4a2e", "#1a120b"],
  office: ["#5b6a78", "#12171c"],
  italy: ["#9a5b33", "#24140a"],
};

/**
 * Mapas com foto em /public/maps/<chave>.webp (o pool da Resenha).
 * Cobblestone (oficial desde a atualização de 17/11/2026, versão com neve) ainda não
 * está no repositório acima: a captura vem de MurkyYT/cs2-map-icons (images/thumbs).
 */
const WITH_PHOTO = new Set([
  "ancient", "anubis", "cache", "cobblestone", "dust2", "inferno", "mirage", "nuke", "overpass", "vertigo",
]);

/** Nomes diferentes para o mesmo mapa ("Dust II", "dust_2", "de_dust2", "de_cbble"). */
const ALIASES: Record<string, string> = { dustii: "dust2", cbble: "cobblestone", cobble: "cobblestone" };

/** Chave do mapa a partir do nome ou do slug: "Dust II" e "de_dust2" viram "dust2". */
export function mapKey(nameOrSlug: string): string {
  const key = nameOrSlug.toLowerCase().replace(/^de_/, "").replace(/[^a-z0-9]/g, "");
  return ALIASES[key] ?? key;
}

/** Caminho da foto do mapa, ou null se ele não tem uma. */
export function mapImage(nameOrSlug: string): string | null {
  const key = mapKey(nameOrSlug);
  return WITH_PHOTO.has(key) ? `/maps/${key}.webp` : null;
}

export function mapBackground(name: string): string {
  const key = mapKey(name);
  const [a, b] = THEMES[key] ?? ["#4a3a24", "#15100a"];
  const img = mapImage(name);
  if (img) {
    // Foto por baixo e um véu escuro por cima para o texto continuar legível.
    return [
      `linear-gradient(180deg, rgb(0 0 0 / 0.1) 15%, ${b}f0)`,
      `url(${img})`,
      `linear-gradient(160deg, ${a}, ${b})`,
    ].join(", ");
  }
  return [
    "repeating-linear-gradient(135deg, rgb(255 255 255 / 0.035) 0 2px, transparent 2px 10px)",
    `radial-gradient(120% 90% at 85% 10%, ${a}, transparent 70%)`,
    `linear-gradient(160deg, ${a}cc, ${b})`,
  ].join(", ");
}

/** Estilo pronto do cartão do mapa: arte cobrindo o cartão, centralizada e sem repetir. */
export function mapArtStyle(name: string): {
  backgroundImage: string;
  backgroundSize: string;
  backgroundPosition: string;
  backgroundRepeat: string;
} {
  return {
    backgroundImage: mapBackground(name),
    backgroundSize: "cover",
    backgroundPosition: "center",
    backgroundRepeat: "no-repeat",
  };
}
