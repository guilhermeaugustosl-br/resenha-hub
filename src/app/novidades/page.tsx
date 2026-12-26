import type { Metadata } from "next";
import { Story } from "./story";

const title = "Novidades · RESENHA HUB";
const description = "Tudo o que entrou no site da Resenha CS2, em imagens e vídeos curtos. É só passar para o lado.";

/** O WhatsApp guarda a imagem do link: trocou a arte, troque o nome do arquivo. O essencial fica no quadrado do meio. */
const capa = { url: "/novidades/capa-1.jpg", width: 1200, height: 630, alt: "Novidades: o Resenha Hub tá subindo de nível" };

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, locale: "pt_BR", type: "website", images: [capa] },
};

/** Aberta a todos, sem login: é o link que vai para o grupo. */
export default function NovidadesPage() {
  return <Story />;
}
