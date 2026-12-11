import Form from "next/form";
import Link from "next/link";
import { PracticeBadge } from "@/components/practice-badge";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { dateTimeBR, formatLabel } from "@/lib/format";
import { filtersQuery, parseFilters } from "@/lib/history";
import { historyFilterOptions, listFinishedMatches } from "@/lib/history-db";
import type { AnyDb } from "@/lib/lobby-db";
import { mapsWon } from "@/lib/result";

export const metadata = { title: "Partidas · RESENHA HUB" };

export default async function PartidasPage({
  searchParams,
}: PageProps<"/partidas">) {
  const me = await requirePlayer();
  const f = parseFilters(await searchParams);
  const db = getDb() as AnyDb;
  const [{ items, hasMore }, options] = await Promise.all([
    listFinishedMatches(db, f),
    historyFilterOptions(db),
  ]);
  const filtered = !!(f.map || f.player || f.from || f.to || f.kind);
  const playerName = options.players.find((p) => p.id === f.player)?.nickname;
  const select =
    "w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-2 text-sm text-zinc-100 outline-none focus:border-amber-500";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold">Partidas</h1>
        <p className="text-sm text-zinc-400">
          Histórico das partidas encerradas, com placar, times e stats.
        </p>
      </div>

      <Form
        action="/partidas"
        className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 sm:grid-cols-6 sm:items-end"
      >
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          Mapa
          <select name="mapa" defaultValue={f.map ?? ""} className={select}>
            <option value="">Todos</option>
            {options.maps.map((m) => (
              <option key={m.slug} value={m.slug}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          Jogador
          <select name="jogador" defaultValue={f.player ?? ""} className={select}>
            <option value="">Todos</option>
            <option value={me.id}>Eu ({me.nickname})</option>
            {options.players
              .filter((p) => p.id !== me.id)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nickname}
                </option>
              ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          De
          <input type="date" name="de" defaultValue={f.from ?? ""} className={select} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          Até
          <input type="date" name="ate" defaultValue={f.to ?? ""} className={select} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          Tipo
          <select name="tipo" defaultValue={f.kind ?? ""} className={select}>
            <option value="">Todas</option>
            <option value="valendo">Valendo</option>
            <option value="treino">Treino</option>
          </select>
        </label>
        <div className="flex gap-2 sm:col-span-1">
          <button className="flex-1 rounded-md bg-amber-500 px-3 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400">
            Filtrar
          </button>
          {filtered && (
            <Link
              href="/partidas"
              className="rounded-md border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:border-zinc-500"
            >
              Limpar
            </Link>
          )}
        </div>
      </Form>

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-800 p-8 text-center text-zinc-500">
          {filtered
            ? "Nenhuma partida com esses filtros."
            : "Nenhuma partida encerrada ainda. Elas aparecem aqui assim que o resultado sai."}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((it) => {
            const won = mapsWon(it.maps);
            const pov = it.playerTeam;
            return (
              <li key={it.id}>
                <Link
                  href={`/partidas/${it.id}`}
                  className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 hover:border-amber-500/60"
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-400">
                    <span>{dateTimeBR.format(it.finishedAt)}</span>
                    <span>· {formatLabel[it.format]}</span>
                    {it.practice && <PracticeBadge />}
                    {pov && (
                      <span
                        className={`ml-auto rounded-full px-2 py-0.5 text-xs font-semibold ${
                          pov === it.winner
                            ? "bg-emerald-500/15 text-emerald-400"
                            : "bg-red-500/15 text-red-400"
                        }`}
                      >
                        {pov === it.winner ? "Vitória" : "Derrota"}
                        {playerName && f.player !== me.id ? ` de ${playerName}` : ""}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-3 sm:text-lg">
                    <TeamName name={it.teamName.A} win={it.winner === "A"} />
                    <span className="shrink-0 text-2xl font-bold tabular-nums">
                      {it.format === "bo1" && it.maps[0]?.scoreA != null
                        ? `${it.maps[0].scoreA} x ${it.maps[0].scoreB}`
                        : `${won.A} x ${won.B}`}
                    </span>
                    <TeamName name={it.teamName.B} win={it.winner === "B"} right />
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {it.maps.map((m) => (
                      <span
                        key={m.order}
                        className="rounded-md bg-zinc-800 px-2 py-1 text-zinc-300"
                      >
                        {m.name}
                        {m.scoreA != null && m.scoreB != null && (
                          <span className="ml-1 tabular-nums text-zinc-500">
                            {m.scoreA}-{m.scoreB}
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {(f.page > 1 || hasMore) && (
        <nav className="flex justify-between text-sm">
          {f.page > 1 ? (
            <Link
              href={`/partidas${filtersQuery(f, { page: f.page - 1 })}`}
              className="text-amber-400 hover:underline"
            >
              ← Mais recentes
            </Link>
          ) : (
            <span />
          )}
          {hasMore && (
            <Link
              href={`/partidas${filtersQuery(f, { page: f.page + 1 })}`}
              className="text-amber-400 hover:underline"
            >
              Mais antigas →
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}

function TeamName({
  name,
  win,
  right,
}: {
  name: string;
  win: boolean;
  right?: boolean;
}) {
  return (
    <span
      className={`min-w-0 flex-1 truncate ${right ? "text-right" : ""} ${
        win ? "font-semibold text-amber-400" : "text-zinc-300"
      }`}
    >
      {win && !right && "🏆 "}Time {name}
      {win && right && " 🏆"}
    </span>
  );
}
