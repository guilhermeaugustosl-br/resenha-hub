import { PageHero } from "@/components/page-hero";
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
      <PageHero map="inferno" kicker="Quem tá on" title="Online agora">
        Quem está com o site aberto neste momento.
      </PageHero>
      <OnlineList nicks={nicks} />
    </div>
  );
}
