/**
 * Cenários do fundo de /lobbies, na ordem em que aparecem (alterna claro e escuro, quente e frio).
 * Arquivos em /public/maps/fundo: `<mapa>.webp` (1920x1080) e `<mapa>-em-pe.webp` (720x1080, o
 * recorte do celular). Mesmas capturas de components/map-art.ts, sem a redução para 800x450.
 */
export const FUNDOS = [
  "mirage", "nuke", "inferno", "ancient", "anubis", "overpass", "dust2", "cobblestone", "vertigo", "cache",
];

export const fundoDoMapa = (mapa: string) => ({
  largo: `/maps/fundo/${mapa}.webp`,
  emPe: `/maps/fundo/${mapa}-em-pe.webp`,
  telaEmPe: "(max-aspect-ratio: 2/3)",
});

/** Cada visita começa em um cenário: muda a cada minuto, pelo relógio, sem precisar de sorteio. */
export const cenarioDaVez = () => Math.floor(Date.now() / 60_000) % FUNDOS.length;
