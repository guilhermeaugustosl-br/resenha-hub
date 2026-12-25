import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { PageHeader } from "@/components/page-header";
import { Button, Select } from "@/components/ui";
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
    <div className="flex flex-col gap-6">
      <PageHeader title={alvo.id === me.id ? "Suas rivalidades" : `Rivalidades de ${alvo.nickname}`} />
      <form className="flex max-w-md items-end gap-3" action="/rivalidades">
        <div className="min-w-0 flex-1">
          <Select label="Jogador" name="jogador" defaultValue={alvo.id}>
            {todos.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nickname}
              </option>
            ))}
          </Select>
        </div>
        <Button variant="secundario">Ver</Button>
      </form>
      <RivalidadesSection playerId={alvo.id} />
    </div>
  );
}
