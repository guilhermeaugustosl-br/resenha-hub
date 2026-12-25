/**
 * Cenários do fundo de /lobbies, na ordem em que aparecem: mapas e cenas de jogo intercalados.
 * Arquivos em /public/maps/fundo: `<nome>.webp` (1920x1080) e `<nome>-em-pe.webp` (720x1080, o
 * recorte do celular). O navegador guarda por um ano: imagem trocada precisa de nome novo.
 * - Mapas: as mesmas capturas de components/map-art.ts, sem a redução para 800x450.
 * - `jogo-*`: capturas oficiais da Valve na página do CS2 na Steam (app 730), escolha do Gui em 25/12/2026.
 */
export const FUNDOS = [
  "mirage", "jogo-explosao", "nuke", "jogo-rajada", "ancient", "jogo-avanco", "overpass", "jogo-fumaca", "dust2",
  "jogo-duelo", "cobblestone", "jogo-emboscada", "vertigo", "jogo-banana", "anubis", "jogo-sombra", "cache", "inferno",
];

export const fundoDoMapa = (mapa: string) => ({
  largo: `/maps/fundo/${mapa}.webp`,
  emPe: `/maps/fundo/${mapa}-em-pe.webp`,
  telaEmPe: "(max-aspect-ratio: 2/3)",
});

/** Cada visita começa em um cenário: muda a cada minuto, pelo relógio, sem precisar de sorteio. */
export const cenarioDaVez = () => Math.floor(Date.now() / 60_000) % FUNDOS.length;
