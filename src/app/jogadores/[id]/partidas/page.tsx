import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { demoConfig, demosForMatches } from "@/lib/demos";
import type { AnyDb } from "@/lib/lobby-db";
import { matchAwards, playerProfile } from "@/lib/stats-db";
import { MatchHistoryTable } from "../match-history";

export const metadata = { title: "Histórico de partidas · RESENHA HUB" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Histórico completo de partidas do jogador (o perfil mostra só as 5 mais recentes). */
export default async function PlayerMatchesPage({ params }: PageProps<"/jogadores/[id]/partidas">) {
  await requirePlayer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const db = getDb() as AnyDb;
  const [p, awards] = await Promise.all([playerProfile(db, id), matchAwards(db, { playerId: id })]);
  if (!p) notFound();
  const demoCfg = demoConfig();
  const demos = demoCfg ? await demosForMatches(db, p.matches.map((m) => m.serverMatchId)) : new Map();

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href={`/jogadores/${p.id}`} className="text-sm text-zinc-400 hover:text-amber-400">
          ‹ {p.nickname}
        </Link>
        <h1 className="text-3xl font-bold">Histórico de partidas</h1>
        <p className="text-sm text-zinc-400">
          {p.played} partida{p.played === 1 ? "" : "s"} · {p.wins} vitória{p.wins === 1 ? "" : "s"}
        </p>
      </div>
      {p.matches.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-800 px-4 py-8 text-center text-zinc-500">
          Nenhuma partida encerrada ainda.
        </p>
      ) : (
        <MatchHistoryTable
          matches={p.matches}
          playerId={p.id}
          perMatch={awards.perMatch}
          situation={awards.situation}
          demos={demos}
          demoCfg={demoCfg}
        />
      )}
    </div>
  );
}
