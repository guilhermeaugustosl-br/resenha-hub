import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { Card } from "@/components/ui";
import { LobbyForm } from "./lobby-form";

export const metadata = { title: "Criar lobby · RESENHA HUB" };

export default async function NewLobbyPage({ searchParams }: PageProps<"/lobbies/novo">) {
  await requirePlayer("organizer");
  // Vindo da agenda: já chega com o horário preenchido.
  const h = (await searchParams).horario;
  const horario = typeof h === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:00$/.test(h) ? h : undefined;
  const servers = await getDb()
    .select({ id: schema.gameServers.id, name: schema.gameServers.name })
    .from(schema.gameServers)
    .where(eq(schema.gameServers.isActive, true))
    .orderBy(asc(schema.gameServers.name));
  return (
    <div className="mx-auto max-w-md">
      <Card as="h1" title="Criar lobby">
        <LobbyForm servers={servers} scheduledAt={horario} />
      </Card>
    </div>
  );
}
