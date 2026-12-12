import { asc, eq, isNotNull, sql } from "drizzle-orm";
import {
  purgeTestData,
  setPlayerLevel,
  setPlayerRole,
} from "@/app/actions/admin";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { displayRating } from "@/lib/balance";
import { ratingToLevel } from "@/lib/levels";
import { roleLabel } from "@/lib/permissions";

export const metadata = { title: "Jogadores · RESENHA HUB" };

export default async function PlayersAdminPage() {
  const me = await requirePlayer("admin");
  const db = getDb();
  const p = schema.players;
  const played = db
    .select({
      playerId: schema.matchPlayers.playerId,
      n: sql<number>`count(*)::int`.as("n"),
    })
    .from(schema.matchPlayers)
    .where(isNotNull(schema.matchPlayers.muAfter))
    .groupBy(schema.matchPlayers.playerId)
    .as("played");
  const rows = await db
    .select({
      id: p.id,
      nickname: p.nickname,
      role: p.role,
      mu: p.ratingMu,
      sigma: p.ratingSigma,
      isTest: p.isTest,
      played: played.n,
    })
    .from(p)
    .leftJoin(played, eq(played.playerId, p.id))
    .where(eq(p.status, "active"))
    .orderBy(asc(p.isTest), asc(sql`lower(${p.nickname})`));
  const real = rows.filter((r) => !r.isTest);
  const tests = rows.length - real.length;
  const select =
    "rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Jogadores</h1>
        <p className="text-sm text-zinc-400">
          O nível inicial (1 a 10) só vale antes da primeira partida. Depois, o
          rating anda sozinho com os resultados.
        </p>
      </div>

      <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
        {real.map((r) => {
          const games = Number(r.played ?? 0);
          return (
            <li
              key={r.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm"
            >
              <span className="min-w-28 flex-1 font-semibold">
                {r.nickname}
              </span>
              <span className="w-24 text-zinc-400">{roleLabel[r.role]}</span>
              <span className="w-28 tabular-nums text-zinc-400">
                rating {displayRating(r.mu, r.sigma).toFixed(1)} · {games}{" "}
                {games === 1 ? "jogo" : "jogos"}
              </span>
              {games === 0 ? (
                <form
                  action={setPlayerLevel}
                  className="flex items-center gap-2"
                >
                  <input type="hidden" name="playerId" value={r.id} />
                  <select
                    name="level"
                    defaultValue={ratingToLevel(r.mu)}
                    className={select}
                    aria-label={`Nível de ${r.nickname}`}
                  >
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((l) => (
                      <option key={l} value={l}>
                        Nível {l}
                      </option>
                    ))}
                  </select>
                  <button className="min-h-10 rounded px-2 text-sm font-semibold text-amber-400 hover:text-amber-300">
                    Salvar
                  </button>
                </form>
              ) : (
                <span className="w-32 text-xs text-zinc-500">
                  nível pelo histórico
                </span>
              )}
              {r.role !== "admin" && r.id !== me.id && (
                <form action={setPlayerRole}>
                  <input type="hidden" name="playerId" value={r.id} />
                  <input
                    type="hidden"
                    name="role"
                    value={r.role === "organizer" ? "member" : "organizer"}
                  />
                  <button className="-ml-2 min-h-10 rounded px-2 text-sm text-zinc-400 hover:text-white">
                    {r.role === "organizer"
                      ? "Tirar organizador"
                      : "Tornar organizador"}
                  </button>
                </form>
              )}
            </li>
          );
        })}
      </ul>

      <section className="rounded-xl border border-zinc-800 p-4">
        <h2 className="section-title mb-1">Jogadores de teste</h2>
        <p className="mb-3 text-sm text-zinc-400">
          Existem {tests} jogadores de teste. Para criá-los, abra um lobby e use
          “Completar com jogadores de teste”. Apagar remove os jogadores de
          teste, os lobbies e as partidas em que eles estavam, e devolve o rating
          dos jogadores reais ao valor de antes.
        </p>
        <form action={purgeTestData}>
          <button
            disabled={tests === 0}
            className="rounded-md border border-red-800 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/10 disabled:opacity-40"
          >
            Apagar dados de teste
          </button>
        </form>
      </section>
    </div>
  );
}
