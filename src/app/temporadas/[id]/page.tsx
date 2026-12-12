import Link from "next/link";
import { notFound } from "next/navigation";
import { Standings } from "@/components/standings";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { dateBR } from "@/lib/format";
import type { AnyDb } from "@/lib/lobby-db";
import { MIN_SEASON_MATCHES } from "@/lib/seasons";
import { getSeason, seasonStandings } from "@/lib/seasons-db";

export const metadata = { title: "Temporada · RESENHA HUB" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function SeasonPage({
  params,
}: PageProps<"/temporadas/[id]">) {
  const me = await requirePlayer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const db = getDb() as AnyDb;
  const season = await getSeason(db, id);
  if (!season) notFound();
  const rows = await seasonStandings(db, season);
  const champion = rows.find((r) => r.position === 1);

  return (
    <div className="flex flex-col gap-4">
      <Link href="/temporadas" className="text-sm text-zinc-500 hover:text-white">
        ← Temporadas
      </Link>
      <div>
        <h1 className="text-2xl font-bold">{season.name}</h1>
        <p className="text-sm text-zinc-400">
          {dateBR.format(season.startsAt)} a{" "}
          {season.endsAt ? dateBR.format(season.endsAt) : "hoje (em andamento)"}
        </p>
      </div>
      {!season.isActive && champion && (
        <div className="flex items-center gap-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-4">
          <span className="text-4xl" aria-hidden>
            🏆
          </span>
          <div>
            <p className="text-xs uppercase tracking-wider text-amber-400/80">
              Campeão
            </p>
            <p className="text-2xl font-bold text-amber-400">
              {champion.nickname}
            </p>
            <p className="text-sm text-zinc-400">
              rating {champion.rating.toFixed(1)} · {champion.wins} vitórias em{" "}
              {champion.played} partidas
            </p>
          </div>
        </div>
      )}
      <Standings rows={rows} meId={me.id} min={MIN_SEASON_MATCHES} />
    </div>
  );
}
