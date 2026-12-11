import Link from "next/link";

export const metadata = { title: "Não encontrado · RESENHA HUB" };

export default function NotFound() {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-6 text-center">
      <h1 className="text-xl font-bold">Página não encontrada</h1>
      <p className="text-sm text-zinc-400">
        O link pode estar errado, ou o lobby foi apagado.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link
          href="/lobbies"
          className="flex min-h-11 items-center rounded-md bg-amber-500 px-5 py-2 font-semibold text-zinc-950 hover:bg-amber-400"
        >
          Ver lobbies
        </Link>
        <Link
          href="/"
          className="flex min-h-11 items-center rounded-md border border-zinc-700 px-5 py-2 font-semibold hover:border-amber-500"
        >
          Início
        </Link>
      </div>
    </section>
  );
}
