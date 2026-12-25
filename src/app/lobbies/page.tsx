import { Icon } from "@/components/icons";
import { LobbyCard, LobbyFeature, splitLobbies } from "@/components/lobby-card";
import { PageHeader } from "@/components/page-header";
import { ButtonLink, Panel } from "@/components/ui";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { activeLobbies } from "@/lib/lobby-list-db";
import { hasRole } from "@/lib/permissions";
import { FundoMapas } from "./fundo-mapas";
import { cenarioDaVez } from "./fundos";

export const metadata = { title: "Lobbies · RESENHA HUB" };

export default async function LobbiesPage() {
  const me = await requirePlayer();
  const { main, others } = splitLobbies(await activeLobbies(getDb() as AnyDb, me.id));
  const canCreate = hasRole(me.role, "organizer");

  return (
    <div className="ambiente ambiente-mapas flex flex-col gap-6 sm:gap-8">
      <FundoMapas inicio={cenarioDaVez()} />
      <PageHeader
        title="Lobbies"
        actions={
          canCreate && (
            <ButtonLink href="/lobbies/novo" variant={main ? "secundario" : "principal"}>
              <Icon name="mais" /> Criar lobby
            </ButtonLink>
          )
        }
      >
        Mix da Resenha
      </PageHeader>
      {main ? (
        <LobbyFeature r={main} />
      ) : (
        <Panel className="py-10 text-center">
          <p className="font-display text-xl font-bold uppercase text-cream">Nenhum lobby aberto agora</p>
          <p className="mt-1 text-sm text-zinc-300">
            {canCreate ? "Crie o primeiro e a galera recebe o aviso." : "Os organizadores avisam quando abrir."}
          </p>
        </Panel>
      )}
      {others.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="section-title text-xl">Outros lobbies</h2>
          <ul className="stagger grid gap-4 md:grid-cols-2">
            {others.map((r) => (
              <li key={r.id}>
                <LobbyCard r={r} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
