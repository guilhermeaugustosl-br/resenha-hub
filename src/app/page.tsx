import Link from "next/link";
import { getCurrentPlayer } from "@/lib/auth";
import { roleLabel } from "@/lib/permissions";
import { Alert } from "@/components/ui";

export default async function Home({ searchParams }: PageProps<"/">) {
  const me = await getCurrentPlayer().catch(() => null);
  const { erro } = await searchParams;

  if (!me) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <h1 className="text-4xl font-bold tracking-tight">RESENHA HUB</h1>
        <p className="max-w-md text-zinc-400">
          Plataforma da comunidade Resenha CS2: lobbies, times balanceados, veto de mapas e ranking.
        </p>
        <p className="text-sm text-zinc-500">Acesso só por convite.</p>
        <Link href="/login" className="rounded-md bg-amber-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-amber-400">
          Entrar
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {erro === "permissao" && <Alert kind="error">Você não tem permissão para acessar aquela página.</Alert>}
      <h1 className="text-3xl font-bold">Fala, {me.nickname}!</h1>
      <p className="text-zinc-400">
        Você entrou como <strong className="text-zinc-200">{roleLabel[me.role]}</strong>. Times balanceados, veto e ranking
        chegam nas próximas etapas.
      </p>
      <Link href="/lobbies" className="self-start rounded-md bg-amber-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-amber-400">
        Ver lobbies
      </Link>
    </div>
  );
}
