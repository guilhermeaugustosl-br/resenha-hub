import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { OnlineList } from "@/components/online";
import { requirePlayer } from "@/lib/auth";

export const metadata = { title: "Online · RESENHA HUB" };

export default async function OnlinePage() {
  await requirePlayer();
  const p = schema.players;
  const nicks = await getDb()
    .select({ id: p.id, nickname: p.nickname })
    .from(p)
    .where(and(eq(p.status, "active"), eq(p.isTest, false)))
    .orderBy(asc(p.nickname));
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">Online agora</h1>
        <p className="text-sm text-zinc-400">Quem está com o site aberto neste momento.</p>
      </div>
      <OnlineList nicks={nicks} />
    </div>
  );
}
