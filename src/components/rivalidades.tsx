import Link from "next/link";
import { getDb } from "@/db";
import type { AnyDb } from "@/lib/lobby-db";
import { MIN_JOGOS_RIVAL } from "@/lib/rivalidades";
import { rivalidadesDe, type ConfrontoNick } from "@/lib/rivalidades-db";

function Bloco({
  titulo,
  dica,
  itens,
}: {
  titulo: string;
  dica: string;
  itens: ConfrontoNick[];
}) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
      <h3 className="font-semibold">{titulo}</h3>
      <p className="mb-2 text-xs text-zinc-500">{dica}</p>
      {itens.length === 0 ? (
        <p className="text-sm text-zinc-600">Ninguém ainda.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {itens.map((c) => (
            <li key={c.playerId} className="flex justify-between gap-2">
              <Link href={`/jogadores/${c.playerId}`} className="truncate hover:underline">
                {c.nickname}
              </Link>
              <span className="tabular-nums text-zinc-400">
                {c.v}V {c.d}D
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Rivalidades e parcerias de um jogador (componente de servidor). */
export async function RivalidadesSection({ playerId }: { playerId: string }) {
  const r = await rivalidadesDe(getDb() as AnyDb, playerId);
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">Rivalidades</h2>
      <p className="text-xs text-zinc-500">
        Pelo resultado das partidas, com pelo menos {MIN_JOGOS_RIVAL} jogos juntos ou contra.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Bloco titulo="Fregueses" dica="Quem perde mais para ele" itens={r.fregueses} />
        <Bloco titulo="Algozes" dica="Quem ganha mais dele" itens={r.algozes} />
        <Bloco titulo="Melhores duplas" dica="Com quem mais ganha no mesmo time" itens={r.melhoresDuplas} />
        <Bloco titulo="Duplas que não encaixam" dica="Com quem mais perde no mesmo time" itens={r.pioresDuplas} />
      </div>
    </section>
  );
}
