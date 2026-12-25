import { ButtonLink } from "@/components/ui";

export const metadata = { title: "Não encontrado · RESENHA HUB" };

export default function NotFound() {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center gap-4 painel p-6 text-center">
      <h1 className="text-2xl font-bold">Página não encontrada</h1>
      <p className="text-zinc-300">
        O link pode estar errado, ou o que você procura foi apagado.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <ButtonLink href="/lobbies">Ver lobbies</ButtonLink>
        <ButtonLink variant="secundario" href="/">
          Início
        </ButtonLink>
      </div>
    </section>
  );
}
