import { getCurrentPlayer } from "@/lib/auth";
import { Alert } from "@/components/ui";
import { getDb } from "@/db";
import type { AnyDb } from "@/lib/lobby-db";
import { tsServer } from "@/lib/teamspeak-db";
import { Chegada } from "./chegada/chegada";
import { Dashboard } from "./dashboard";
import { TourInvite } from "@/components/help-menu";
import { InstallAppBanner } from "@/components/install-app";

export default async function Home({ searchParams }: PageProps<"/">) {
  const me = await getCurrentPlayer().catch(() => null);
  const { erro } = await searchParams;

  if (!me) return <Chegada />;

  const ts = !!(await tsServer(getDb() as AnyDb).catch(() => null));

  return (
    <div className="flex flex-col gap-6">
      {erro === "permissao" && <Alert kind="error">Você não tem permissão para acessar aquela página.</Alert>}
      <div className="flex flex-col gap-3 empty:hidden">
        <TourInvite role={me.role} ts={ts} />
        <InstallAppBanner />
      </div>
      <Dashboard me={me} />
    </div>
  );
}
