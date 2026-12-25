import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { PageHeader } from "@/components/page-header";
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
    <div className="flex flex-col gap-6">
      <PageHeader title="Online agora">Quem está com o site aberto neste momento.</PageHeader>
      <OnlineList nicks={nicks} />
    </div>
  );
}
