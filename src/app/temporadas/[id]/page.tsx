import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/ui";
import { Standings } from "@/components/standings";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { dateBR } from "@/lib/format";
import type { AnyDb } from "@/lib/lobby-db";
import { MIN_SEASON_MATCHES } from "@/lib/seasons";
import { getSeason, seasonStandings } from "@/lib/seasons-db";
import { toRp } from "@/lib/balance";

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
    <div className="flex flex-col gap-6">
      <PageHeader title={season.name}>
        {dateBR.format(season.startsAt)} a {season.endsAt ? dateBR.format(season.endsAt) : "hoje (em andamento)"}
      </PageHeader>
      {!season.isActive && champion && (
        <Panel destaque className="flex items-center gap-4">
          <Icon name="trofeu" className="size-10 text-amber-300" />
          <div className="min-w-0">
            <p className="text-sm text-zinc-300">Campeão</p>
            <p className="font-display text-2xl font-bold wrap-break-word text-amber-300">{champion.nickname}</p>
            <p className="text-sm text-zinc-300">
              {toRp(champion.rating)} RP · {champion.wins} vitórias em {champion.played} partidas
            </p>
          </div>
        </Panel>
      )}
      <Standings rows={rows} meId={me.id} min={MIN_SEASON_MATCHES} />
    </div>
  );
}
