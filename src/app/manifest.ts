import type { MetadataRoute } from "next";

/** Permite "Adicionar à tela inicial" no celular com o ícone da Resenha. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RESENHA HUB",
    short_name: "Resenha",
    description: "Mix competitivo da comunidade Resenha CS2",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0b0907",
    theme_color: "#0b0907",
    lang: "pt-BR",
    // O Chrome no Android só oferece "Instalar app" com ícones de 192 e 512 px.
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/logo-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    // Atalhos ao segurar o ícone na tela inicial.
    shortcuts: [
      { name: "Lobbies", url: "/lobbies" },
      { name: "Ranking", url: "/ranking" },
    ],
  };
}
