import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { RivalidadesSection } from "@/components/rivalidades";
import { requirePlayer } from "@/lib/auth";

export const metadata = { title: "Rivalidades · RESENHA HUB" };

export default async function RivalidadesPage({ searchParams }: PageProps<"/rivalidades">) {
  const me = await requirePlayer();
  const { jogador } = await searchParams;
  const p = schema.players;
  const todos = await getDb()
    .select({ id: p.id, nickname: p.nickname })
    .from(p)
    .where(and(eq(p.status, "active"), eq(p.isTest, false)))
    .orderBy(asc(p.nickname));
  const alvo = todos.find((x) => x.id === jogador) ?? todos.find((x) => x.id === me.id) ?? { id: me.id, nickname: me.nickname };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">Rivalidades de {alvo.id === me.id ? "você" : alvo.nickname}</h1>
        <form className="flex gap-2" action="/rivalidades">
          <select
            name="jogador"
            defaultValue={alvo.id}
            aria-label="Jogador"
            className="min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
          >
            {todos.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nickname}
              </option>
            ))}
          </select>
          <button className="rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold hover:border-zinc-500">
            Ver
          </button>
        </form>
      </div>
      <RivalidadesSection playerId={alvo.id} />
    </div>
  );
}
