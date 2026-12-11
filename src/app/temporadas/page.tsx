import Link from "next/link";
import { closeSeason, openSeason } from "@/app/actions/seasons";
import { Alert, Button } from "@/components/ui";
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
      <div>
        <h1 className="text-2xl font-bold">Temporadas</h1>
        <p className="text-sm text-zinc-400">
          Cada temporada começa do zero: todo mundo com a mesma nota, e só
          contam as partidas jogadas nela. Para disputar o título é preciso
          jogar pelo menos {MIN_SEASON_MATCHES} partidas. A nota geral do{" "}
          <Link href="/ranking" className="text-amber-400 hover:underline">
            ranking
          </Link>{" "}
          continua valendo para montar os times.
        </p>
      </div>

      {typeof aviso === "string" && <Alert kind="ok">{aviso}</Alert>}

      {active ? (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-semibold text-amber-400">
              {active.name}
            </h2>
            <span className="text-sm text-zinc-500">
              em andamento desde {dateBR.format(active.startsAt)}
            </span>
          </div>
          <Standings rows={rows} meId={me.id} min={MIN_SEASON_MATCHES} />
        </section>
      ) : (
        <p className="rounded-xl border border-dashed border-zinc-800 px-4 py-8 text-center text-zinc-500">
          Nenhuma temporada em andamento.{" "}
          {isAdmin ? "Abra uma abaixo." : "O admin avisa quando começar."}
        </p>
      )}

      {isAdmin && (
        <section className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
          <h2 className="font-semibold">Administração</h2>
          {active ? (
            <form action={closeSeason} className="flex flex-col gap-3">
              <input type="hidden" name="id" value={active.id} />
              <p className="text-sm text-zinc-400">
                Encerrar congela a classificação e grava o campeão. Partidas
                que ainda estiverem em jogo vão contar na próxima temporada.
                Não dá para desfazer.
              </p>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="confirm" required /> Confirmo que
                quero encerrar a {active.name}
              </label>
              <Button className="self-start">Encerrar temporada</Button>
            </form>
          ) : (
            <form action={openSeason} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium text-zinc-300">
                  Nome da temporada
                </span>
                <input
                  name="name"
                  required
                  minLength={3}
                  maxLength={60}
                  defaultValue={suggestSeasonName(seasons.length)}
                  className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 outline-none focus:border-amber-500"
                />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="adopt" /> Incluir as partidas já
                encerradas que ainda não têm temporada
              </label>
              <Button className="self-start">Abrir temporada</Button>
            </form>
          )}
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Anteriores</h2>
        {past.length === 0 ? (
          <p className="text-sm text-zinc-500">
            Nenhuma temporada encerrada ainda.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {past.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/temporadas/${s.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-4 py-3 hover:border-amber-500/60"
                >
                  <span className="flex flex-col">
                    <span className="font-semibold">{s.name}</span>
                    <span className="text-xs text-zinc-500">
                      {dateBR.format(s.startsAt)} a{" "}
                      {s.endsAt ? dateBR.format(s.endsAt) : "?"}
                    </span>
                  </span>
                  <span className="text-sm">
                    {s.champion ? (
                      <>
                        🏆{" "}
                        <strong className="text-amber-400">{s.champion}</strong>
                      </>
                    ) : (
                      <span className="text-zinc-500">sem campeão</span>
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
