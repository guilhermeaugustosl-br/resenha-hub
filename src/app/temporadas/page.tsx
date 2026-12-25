import Link from "next/link";
import { closeSeason, openSeason } from "@/app/actions/seasons";
import { Empty, LINK } from "@/components/data";
import { Icon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { Alert, Button, Check, Field, Panel } from "@/components/ui";
import { Standings } from "@/components/standings";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { dateBR } from "@/lib/format";
import type { AnyDb } from "@/lib/lobby-db";
import { hasRole } from "@/lib/permissions";
import { MIN_SEASON_MATCHES, suggestSeasonName } from "@/lib/seasons";
import { listSeasons, seasonStandings } from "@/lib/seasons-db";

export const metadata = { title: "Temporadas · RESENHA HUB" };

export default async function SeasonsPage({
  searchParams,
}: PageProps<"/temporadas">) {
  const me = await requirePlayer();
  const { aviso } = await searchParams;
  const db = getDb() as AnyDb;
  const seasons = await listSeasons(db);
  const active = seasons.find((s) => s.isActive) ?? null;
  const past = seasons.filter((s) => !s.isActive);
  const rows = active ? await seasonStandings(db, active) : [];
  const isAdmin = hasRole(me.role, "admin");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Temporadas">
        <p>
          Cada temporada começa do zero: todo mundo com o mesmo RP, e só
          contam as partidas jogadas nela. Para disputar o título é preciso
          jogar pelo menos {MIN_SEASON_MATCHES} partidas. O RP geral do{" "}
          <Link href="/ranking" className={LINK}>
            ranking
          </Link>{" "}
          continua valendo para montar os times.
        </p>
      </PageHeader>

      {typeof aviso === "string" && <Alert kind="ok">{aviso}</Alert>}

      {active ? (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-2xl font-bold text-amber-300">
              {active.name}
            </h2>
            <span className="text-sm text-zinc-300">
              em andamento desde {dateBR.format(active.startsAt)}
            </span>
          </div>
          <Standings rows={rows} meId={me.id} min={MIN_SEASON_MATCHES} />
        </section>
      ) : (
        <Empty>
          Nenhuma temporada em andamento.{" "}
          {isAdmin ? "Abra uma abaixo." : "O admin avisa quando começar."}
        </Empty>
      )}

      {isAdmin && (
        <Panel>
          <h2 className="mb-4 text-xl font-bold">Administração</h2>
          {active ? (
            <form action={closeSeason} className="flex flex-col gap-3">
              <input type="hidden" name="id" value={active.id} />
              <p className="max-w-prose text-sm text-zinc-300">
                Encerrar congela a classificação e grava o campeão. Partidas
                que ainda estiverem em jogo vão contar na próxima temporada.
                Não dá para desfazer.
              </p>
              <Check name="confirm" required label={`Confirmo que quero encerrar a ${active.name}`} />
              <Button variant="perigo" className="self-start">Encerrar temporada</Button>
            </form>
          ) : (
            <form action={openSeason} className="flex flex-col gap-3">
              <Field
                label="Nome da temporada"
                name="name"
                required
                minLength={3}
                maxLength={60}
                defaultValue={suggestSeasonName(seasons.length)}
              />
              <Check name="adopt" label="Incluir as partidas já encerradas que ainda não têm temporada" />
              <Button className="self-start">Abrir temporada</Button>
            </form>
          )}
        </Panel>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="section-title text-xl">Anteriores</h2>
        {past.length === 0 ? (
          <Empty>Nenhuma temporada encerrada ainda.</Empty>
        ) : (
          <ul className="flex flex-col gap-2">
            {past.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/temporadas/${s.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 painel px-4 py-3 hover:border-linha-campo"
                >
                  <span className="flex flex-col">
                    <span className="text-base font-semibold">{s.name}</span>
                    <span className="text-meta text-zinc-400">
                      {dateBR.format(s.startsAt)} a{" "}
                      {s.endsAt ? dateBR.format(s.endsAt) : "?"}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 text-sm">
                    {s.champion ? (
                      <>
                        <Icon name="trofeu" className="size-4 text-amber-300" />
                        <strong className="text-amber-300">{s.champion}</strong>
                      </>
                    ) : (
                      <span className="text-zinc-400">sem campeão</span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
