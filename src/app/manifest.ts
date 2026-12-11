import type { MetadataRoute } from "next";

/** Permite "Adicionar à tela inicial" no celular com o ícone da Resenha. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RESENHA HUB",
    short_name: "Resenha",
    description: "Mix competitivo da comunidade Resenha CS2",
    start_url: "/",
    display: "standalone",
    background_color: "#0b0907",
    theme_color: "#0b0907",
    lang: "pt-BR",
    icons: [
      { src: "/logo-512.png", sizes: "512x512", type: "image/png" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
