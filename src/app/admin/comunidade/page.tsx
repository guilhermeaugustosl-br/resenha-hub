import Link from "next/link";
import { deleteCommunityLink } from "@/app/actions/community-links";
import { Empty, LINK, LIST } from "@/components/data";
import { Icon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { Button, Card } from "@/components/ui";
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
      <Card as="h1" title="Links da comunidade">
        <p className="text-sm text-zinc-300">
          Falta aplicar a migração <code>drizzle/0022_community_links.sql</code> no Supabase (SQL Editor). Depois disso esta tela libera.
        </p>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Links da comunidade">
        <p>
          O que aparece na página{" "}
          <Link href="/comunidade" className={LINK}>
            Comunidade
          </Link>
          , só para quem está logado. As senhas ficam só no banco, nunca no código.
        </p>
      </PageHeader>
      <Card title="Adicionar item">
        <LinkForm />
      </Card>
      {groupBySection(links).map((s) => (
        <section key={s.id}>
          <h2 className="section-title mb-3 text-xl">{s.title}</h2>
          {s.links.length === 0 ? (
            <Empty>Nada aqui ainda.</Empty>
          ) : (
            <ul className={LIST}>
              {s.links.map((l) => (
                <li key={l.id}>
                  <details className="group/item">
                    <summary className="flex min-h-13 cursor-pointer list-none flex-wrap items-center gap-x-3 px-4 py-2 text-sm hover:text-amber-300 [&::-webkit-details-marker]:hidden">
                      <span className="w-6 text-zinc-400 tabular-nums">{l.position}</span>
                      <span className="text-base font-medium">{l.label}</span>
                      <span className="text-zinc-400">{kindLabel(l.kind)}</span>
                      <span className="ml-auto flex items-center gap-1 font-medium text-amber-300">
                        Editar
                        <Icon name="seta" className="size-4 transition-transform group-open/item:rotate-90 motion-reduce:transition-none" />
                      </span>
                    </summary>
                    <div className="flex flex-col gap-4 px-4 pt-2 pb-4">
                      <LinkForm link={l} />
                      <form action={deleteCommunityLink} className="self-end">
                        <input type="hidden" name="id" value={l.id} />
                        <Button variant="perigo">Apagar este item</Button>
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
