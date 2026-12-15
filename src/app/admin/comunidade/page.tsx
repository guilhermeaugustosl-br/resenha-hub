import Link from "next/link";
import { deleteCommunityLink } from "@/app/actions/community-links";
import { Card } from "@/components/ui";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { groupBySection, KINDS } from "@/lib/community-links";
import { listCommunityLinks } from "@/lib/community-links-db";
import type { AnyDb } from "@/lib/lobby-db";
import { LinkForm } from "./link-form";

export const metadata = { title: "Links da comunidade · RESENHA HUB" };

const kindLabel = (k: string) => KINDS.find((x) => x.id === k)?.label.split(" (")[0] ?? k;

export default async function AdminComunidadePage() {
  await requirePlayer("admin");
  const links = await listCommunityLinks(getDb() as AnyDb);

  if (links === null) {
    return (
      <Card title="Links da comunidade">
        <p className="text-sm text-zinc-400">
          Falta aplicar a migração <code>drizzle/0022_community_links.sql</code> no Supabase (SQL Editor). Depois disso esta tela libera.
        </p>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Card title="Adicionar à página Comunidade">
        <p className="mb-4 text-sm text-zinc-400">
          Só quem está logado vê a <Link href="/comunidade" className="text-amber-400 underline">página</Link>. As senhas ficam só
          no banco, nunca no código.
        </p>
        <LinkForm />
      </Card>
      {groupBySection(links).map((s) => (
        <section key={s.id}>
          <h2 className="section-title mb-3 text-xl">{s.title}</h2>
          {s.links.length === 0 ? (
            <p className="text-sm text-zinc-500">Nada aqui ainda.</p>
          ) : (
            <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
              {s.links.map((l) => (
                <li key={l.id} className="px-4 py-3">
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      <span className="tabular-nums text-zinc-600">{l.position}</span>
                      <span className="font-medium">{l.label}</span>
                      <span className="text-zinc-500">{kindLabel(l.kind)}</span>
                      <span className="ml-auto text-amber-400">Editar</span>
                    </summary>
                    <div className="mt-4 flex flex-col gap-3">
                      <LinkForm link={l} />
                      <form action={deleteCommunityLink} className="self-end">
                        <input type="hidden" name="id" value={l.id} />
                        <button className="text-sm text-red-400 hover:text-red-300">Apagar este item</button>
                      </form>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
