import Link from "next/link";
import { CELL } from "@/components/data";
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
    <div className={`${CELL} min-w-0 p-4`}>
      <h3 className="font-display text-lg leading-tight font-bold text-zinc-100">{titulo}</h3>
      <p className="text-meta text-zinc-400">{dica}</p>
      {itens.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-300">Ninguém ainda.</p>
      ) : (
        <ul className="mt-2 text-sm">
          {itens.map((c) => (
            <li key={c.playerId} className="relative flex min-h-11 items-center justify-between gap-2 border-t border-zinc-700/60">
              <Link href={`/jogadores/${c.playerId}`} className="truncate text-zinc-100 after:absolute after:inset-0 hover:underline">
                {c.nickname}
              </Link>
              <span className="shrink-0 text-zinc-300 tabular-nums">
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
      <h2 className="section-title text-xl">Rivalidades</h2>
      <p className="text-sm text-zinc-300">
        Pelo resultado das partidas, com pelo menos {MIN_JOGOS_RIVAL} jogos juntos ou contra.
      </p>
      <div className="painel grid grid-cols-2 overflow-hidden md:grid-cols-4">
        <Bloco titulo="Fregueses" dica="Quem perde mais para ele" itens={r.fregueses} />
        <Bloco titulo="Algozes" dica="Quem ganha mais dele" itens={r.algozes} />
        <Bloco titulo="Melhores duplas" dica="Com quem mais ganha no mesmo time" itens={r.melhoresDuplas} />
        <Bloco titulo="Duplas que não encaixam" dica="Com quem mais perde no mesmo time" itens={r.pioresDuplas} />
      </div>
    </section>
  );
}
