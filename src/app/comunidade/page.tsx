import Link from "next/link";
import type { ReactNode } from "react";
import { chipClass, Empty, LINK } from "@/components/data";
import { Icon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { ButtonLink, buttonClass, Panel } from "@/components/ui";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { groupBySection, siteName, youtubeId, type CommunityLink, type SectionId } from "@/lib/community-links";
import { listCommunityLinks } from "@/lib/community-links-db";
import type { AnyDb } from "@/lib/lobby-db";
import { hasRole } from "@/lib/permissions";
import { CopyField } from "./copy-field";

export const metadata = { title: "Comunidade · RESENHA HUB" };

function Svg({ children, className = "size-6" }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

const SECTION_ICONS: Record<SectionId, ReactNode> = {
  teamspeak: (
    <Svg>
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <rect x="3" y="14" width="4" height="6" rx="1.5" />
      <rect x="17" y="14" width="4" height="6" rx="1.5" />
    </Svg>
  ),
  servidor: (
    <Svg>
      <circle cx="12" cy="12" r="7.5" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 2v5M12 17v5M2 12h5M17 12h5" />
    </Svg>
  ),
  comunidade: (
    <Svg>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 19c.6-3.3 3-5 6-5s5.4 1.7 6 5" />
      <circle cx="17" cy="9" r="2.4" />
      <path d="M16.5 14c2.4 0 4 1.4 4.5 4" />
    </Svg>
  ),
};

const ext = { target: "_blank", rel: "noopener noreferrer" } as const;
const isExternalApp = (url: string) => /^(steam|ts3server):/i.test(url);

function CopyItem({ l }: { l: CommunityLink }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-sm font-medium text-zinc-100">{l.label}</span>
        {l.note && <span className="text-meta text-zinc-400">{l.note}</span>}
      </div>
      <CopyField value={l.value!} label={l.label} />
      {l.url && (
        <a
          href={l.url}
          {...(isExternalApp(l.url) ? {} : ext)}
          className={`${buttonClass("principal")} self-start`}
        >
          {/^steam:/i.test(l.url) ? "Abrir no CS2" : /^ts3server:/i.test(l.url) ? "Abrir no TeamSpeak" : "Abrir"}
          <Icon name="externo" className="size-4" />
        </a>
      )}
    </div>
  );
}

function PasswordItem({ l }: { l: CommunityLink }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-controle border border-zinc-700 p-3">
      <div className="flex items-center gap-2">
        <Svg className="size-4 text-amber-300">
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </Svg>
        <span className="font-semibold text-zinc-100">{l.label}</span>
      </div>
      {l.note && <span className="text-meta text-zinc-400">{l.note}</span>}
      <CopyField value={l.value!} label={`senha de ${l.label}`} secret />
    </div>
  );
}

function VideoItem({ l }: { l: CommunityLink }) {
  const id = youtubeId(l.url!);
  return (
    <a
      href={id ? `https://www.youtube.com/watch?v=${id}` : l.url!}
      {...ext}
      className="group flex min-h-16 items-center gap-4 rounded-controle border border-zinc-700 p-4 hover:border-linha-campo"
    >
      <span
        aria-hidden
        className="flex size-11 shrink-0 items-center justify-center rounded-controle bg-amber-500 text-zinc-950"
      >
        <svg viewBox="0 0 24 24" className="ml-0.5 size-5" fill="currentColor" aria-hidden>
          <path d="M7 4.5v15l12.5-7.5z" />
        </svg>
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-meta text-zinc-400">Vídeo</span>
        <span className="font-semibold text-zinc-100 group-hover:text-amber-300">{l.label}</span>
        <span className="text-meta text-zinc-400">{l.note ?? "Assistir no YouTube"}</span>
      </span>
    </a>
  );
}

function LinkItem({ l }: { l: CommunityLink }) {
  return (
    <a
      href={l.url!}
      {...(isExternalApp(l.url!) ? {} : ext)}
      className="group flex min-h-16 items-center gap-3 rounded-controle border border-zinc-700 p-4 hover:border-linha-campo"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold text-zinc-100">{l.label}</span>
        <span className="truncate text-meta text-zinc-400">{l.note ?? siteName(l.url!)}</span>
        {l.note && <span className="truncate text-meta text-zinc-400">{siteName(l.url!)}</span>}
      </span>
      <Icon name="externo" className="size-5 text-zinc-400 group-hover:text-amber-300" />
    </a>
  );
}

export default async function ComunidadePage() {
  const me = await requirePlayer();
  const admin = hasRole(me.role, "admin");
  const links = await listCommunityLinks(getDb() as AnyDb);
  const sections = groupBySection(links ?? []).filter((s) => admin || s.links.length > 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Comunidade"
        actions={
          admin && (
            <ButtonLink variant="secundario" href="/admin/comunidade">
              Editar
            </ButtonLink>
          )
        }
      >
        TeamSpeak, servidor e links da galera num lugar só. Toque para copiar ou abrir.
      </PageHeader>

      {links === null && (
        <Empty>
          Esta página ainda está sendo preparada. {admin && "Falta aplicar a migração 0022 no Supabase."}
        </Empty>
      )}

      {links !== null && sections.length === 0 && (
        <Empty>Nenhum link cadastrado ainda.</Empty>
      )}

      {sections.length > 1 && (
        <nav aria-label="Ir para" className="flex flex-wrap gap-2">
          {sections.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className={chipClass(false)}
            >
              {s.title}
            </a>
          ))}
        </nav>
      )}

      {sections.map((s) => {
        const copies = s.links.filter((l) => l.kind === "copy");
        const passwords = s.links.filter((l) => l.kind === "password");
        const cards = s.links.filter((l) => l.kind === "video" || l.kind === "link");
        return (
          <Panel key={s.id} id={s.id} className="scroll-mt-28">
            <header className="mb-5 flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-controle bg-amber-500/15 text-amber-300">
                {SECTION_ICONS[s.id]}
              </span>
              <div>
                <h2 className="text-2xl leading-tight font-bold">{s.title}</h2>
                <p className="text-sm text-zinc-300">{s.subtitle}</p>
              </div>
            </header>

            {s.links.length === 0 && (
              <p className="text-sm text-zinc-300">
                Vazio. <Link href="/admin/comunidade" className={LINK}>Adicionar itens</Link>
              </p>
            )}

            <div className="flex flex-col gap-5">
              {copies.length > 0 && (
                <div className="flex flex-col gap-4">
                  {copies.map((l) => (
                    <CopyItem key={l.id} l={l} />
                  ))}
                </div>
              )}
              {passwords.length > 0 && (
                <div>
                  <h3 className="mb-2 text-sm font-medium text-zinc-100">Salas com senha</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {passwords.map((l) => (
                      <PasswordItem key={l.id} l={l} />
                    ))}
                  </div>
                </div>
              )}
              {cards.length > 0 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {cards.map((l) => (l.kind === "video" ? <VideoItem key={l.id} l={l} /> : <LinkItem key={l.id} l={l} />))}
                </div>
              )}
            </div>
          </Panel>
        );
      })}

      <p className="text-center text-sm text-zinc-400">
        Só quem está logado vê esta página. Não repasse as senhas fora da Resenha.
      </p>
    </div>
  );
}
