import type { Metadata } from "next";
import { Story } from "./story";

const title = "Novidades · RESENHA HUB";
const description = "Tudo o que entrou no site da Resenha CS2, em imagens e vídeos curtos. É só passar para o lado.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, locale: "pt_BR", type: "website", images: ["/opengraph-image.jpg"] },
};

/** Aberta a todos, sem login: é o link que vai para o grupo. */
export default function NovidadesPage() {
  return <Story />;
}
