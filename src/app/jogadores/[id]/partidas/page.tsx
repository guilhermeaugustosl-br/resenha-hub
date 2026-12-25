import Link from "next/link";
import { notFound } from "next/navigation";
import { Empty } from "@/components/data";
import { PageHeader } from "@/components/page-header";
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
    <div className="flex flex-col gap-6">
      <PageHeader title="Histórico de partidas">
        <Link href={`/jogadores/${p.id}`} className="font-medium text-amber-300 hover:underline">
          {p.nickname}
        </Link>
        , {p.played} partida{p.played === 1 ? "" : "s"} e {p.wins} vitória{p.wins === 1 ? "" : "s"}
      </PageHeader>
      {p.matches.length === 0 ? (
        <Empty>Nenhuma partida encerrada ainda.</Empty>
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
