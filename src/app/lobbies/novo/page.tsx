import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { Card } from "@/components/ui";
import { LobbyForm } from "./lobby-form";

export const metadata = { title: "Criar lobby · RESENHA HUB" };

export default async function NewLobbyPage() {
  await requirePlayer("organizer");
  const servers = await getDb()
    .select({ id: schema.gameServers.id, name: schema.gameServers.name })
    .from(schema.gameServers)
    .where(eq(schema.gameServers.isActive, true))
    .orderBy(asc(schema.gameServers.name));
  return (
    <div className="mx-auto max-w-md">
      <Card title="Criar lobby">
        <LobbyForm servers={servers} />
      </Card>
    </div>
  );
}
