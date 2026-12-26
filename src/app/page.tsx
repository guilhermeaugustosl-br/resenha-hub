import { getCurrentPlayer } from "@/lib/auth";
import { Alert } from "@/components/ui";
import { getDb } from "@/db";
import type { AnyDb } from "@/lib/lobby-db";
import { tsServer } from "@/lib/teamspeak-db";
import { Chegada } from "./chegada/chegada";
import { Dashboard } from "./dashboard";
import { AvisoInicio } from "@/components/aviso-inicio";

export default async function Home({ searchParams }: PageProps<"/">) {
  const me = await getCurrentPlayer().catch(() => null);
  const { erro } = await searchParams;

  if (!me) return <Chegada />;

  const ts = !!(await tsServer(getDb() as AnyDb).catch(() => null));

  return (
    <div className="flex flex-col gap-6">
      {erro === "permissao" && <Alert kind="error">Você não tem permissão para acessar aquela página.</Alert>}
      <div className="vaga-aviso">
        <AvisoInicio role={me.role} ts={ts} />
      </div>
      <Dashboard me={me} />
    </div>
  );
}
