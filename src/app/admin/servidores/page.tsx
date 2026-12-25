import { asc } from "drizzle-orm";
import { toggleServer } from "@/app/actions/servers";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { Empty, LIST } from "@/components/data";
import { PageHeader } from "@/components/page-header";
import { Badge, Button, Card } from "@/components/ui";
import type { AnyDb } from "@/lib/lobby-db";
import { tsServer } from "@/lib/teamspeak-db";
import { SecretsForm } from "./secrets-form";
import { ServerForm } from "./server-form";
import { TeamspeakServerForm } from "./teamspeak-server-form";

export const metadata = { title: "Servidores · RESENHA HUB" };

export default async function ServersPage() {
  await requirePlayer("admin");
  const s = schema.gameServers;
  const rows = await getDb()
    .select({
      id: s.id,
      name: s.name,
      host: s.host,
      port: s.port,
      hasPassword: s.passwordEnc,
      hasRcon: s.rconPasswordEnc,
      isActive: s.isActive,
    })
    .from(s)
    .orderBy(asc(s.name));
  const ts = await tsServer(getDb() as AnyDb);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Servidores">
        As senhas ficam criptografadas no banco. A do servidor só aparece para os 10 confirmados de cada lobby; a RCON
        nunca sai do site.
      </PageHeader>
      <Card title="Cadastrar servidor">
        <ServerForm />
      </Card>
      <section>
        <h2 className="section-title mb-3 text-xl">Cadastrados</h2>
        {rows.length === 0 ? (
          <Empty>Nenhum servidor cadastrado.</Empty>
        ) : (
          <ul className={LIST}>
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
                <span className="text-base font-semibold text-zinc-100">{r.name}</span>
                <span className="font-mono text-zinc-300">
                  {r.host}:{r.port}
                </span>
                <span className="flex flex-wrap gap-2">
                  <Badge tone={r.isActive ? "ok" : "neutro"}>{r.isActive ? "Ativo" : "Desativado"}</Badge>
                  <Badge tone={r.hasRcon ? "ok" : "neutro"}>{r.hasRcon ? "RCON ok" : "sem RCON"}</Badge>
                  <Badge>{r.hasPassword ? "com senha" : "sem senha"}</Badge>
                </span>
                <form action={toggleServer} className="sm:ml-auto">
                  <input type="hidden" name="id" value={r.id} />
                  <Button variant="secundario">{r.isActive ? "Desativar" : "Ativar"}</Button>
                </form>
                <SecretsForm id={r.id} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <Card title="TeamSpeak">
        <TeamspeakServerForm address={ts && `${ts.host}:${ts.voicePort}`} />
      </Card>
    </div>
  );
}
