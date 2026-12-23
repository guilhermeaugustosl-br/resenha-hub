import { asc } from "drizzle-orm";
import { toggleServer } from "@/app/actions/servers";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { Card } from "@/components/ui";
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
      <Card title="Cadastrar servidor">
        <ServerForm />
      </Card>
      <section>
        <h2 className="mb-3 text-xl font-bold">Servidores</h2>
        {rows.length === 0 ? (
          <p className="text-zinc-500">Nenhum servidor cadastrado.</p>
        ) : (
          <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
            {rows.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center gap-4 px-4 py-3 text-sm"
              >
                <span className="font-medium">{r.name}</span>
                <span className="font-mono text-zinc-400">
                  {r.host}:{r.port}
                </span>
                <span className="text-zinc-500">
                  {r.hasPassword ? "com senha" : "sem senha"}
                </span>
                <span
                  className={r.hasRcon ? "text-emerald-400" : "text-zinc-500"}
                >
                  {r.hasRcon ? "RCON ok" : "sem RCON"}
                </span>
                <span
                  className={`ml-auto ${r.isActive ? "text-emerald-400" : "text-zinc-500"}`}
                >
                  {r.isActive ? "Ativo" : "Desativado"}
                </span>
                <form action={toggleServer}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="text-zinc-400 hover:text-white">
                    {r.isActive ? "Desativar" : "Ativar"}
                  </button>
                </form>
                <SecretsForm id={r.id} />
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-zinc-500">
          As senhas ficam criptografadas no banco. A do servidor só aparece para
          os 10 confirmados de cada lobby; a RCON nunca sai do site.
        </p>
      </section>
      <Card title="TeamSpeak">
        <TeamspeakServerForm address={ts && `${ts.host}:${ts.voicePort}`} />
      </Card>
    </div>
  );
}
