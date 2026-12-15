import Link from "next/link";
import type { ReactNode } from "react";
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
      <div className="flex items-baseline justify-between gap-2">
        <span className="eyebrow text-zinc-400">{l.label}</span>
        {l.note && <span className="truncate text-xs text-zinc-500">{l.note}</span>}
      </div>
      <CopyField value={l.value!} label={l.label} />
      {l.url && (
        <a
          href={l.url}
          {...(isExternalApp(l.url) ? {} : ext)}
          className="btn btn-glow min-h-11 self-start rounded-md bg-amber-500 px-4 text-sm text-zinc-950 hover:bg-amber-400"
        >
          {/^steam:/i.test(l.url) ? "Abrir no CS2" : /^ts3server:/i.test(l.url) ? "Abrir no TeamSpeak" : "Abrir"}
          <Svg className="size-4">
            <path d="M7 17 17 7M9 7h8v8" />
          </Svg>
        </a>
      )}
    </div>
  );
}

function PasswordItem({ l }: { l: CommunityLink }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3">
      <div className="flex items-center gap-2">
        <Svg className="size-4 text-amber-500">
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </Svg>
        <span className="font-display font-bold tracking-wide text-zinc-100 uppercase">{l.label}</span>
      </div>
      {l.note && <span className="text-xs text-zinc-500">{l.note}</span>}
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
      className="group relative flex min-h-28 items-center gap-4 overflow-hidden rounded-xl border border-zinc-800 bg-[radial-gradient(120%_120%_at_0%_0%,rgb(232_159_26/0.18),transparent_55%),linear-gradient(135deg,#1a140e,#0b0907)] p-4 transition-colors hover:border-amber-500/60"
    >
      <span
        aria-hidden
        className="flex size-14 shrink-0 items-center justify-center rounded-full bg-amber-500 text-zinc-950 shadow-[0_0_0_6px_rgb(232_159_26/0.15),0_8px_24px_-6px_rgb(232_159_26/0.7)] transition-transform group-hover:scale-105"
      >
        <svg viewBox="0 0 24 24" className="ml-1 size-6" fill="currentColor" aria-hidden>
          <path d="M7 4.5v15l12.5-7.5z" />
        </svg>
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="eyebrow text-amber-500">Vídeo</span>
        <span className="font-display text-lg leading-tight font-bold tracking-wide text-cream uppercase">{l.label}</span>
        <span className="text-xs text-zinc-500">{l.note ?? "Assistir no YouTube"}</span>
      </span>
    </a>
  );
}

function LinkItem({ l }: { l: CommunityLink }) {
  return (
    <a
      href={l.url!}
      {...(isExternalApp(l.url!) ? {} : ext)}
      className="group flex min-h-16 items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 transition-colors hover:border-amber-500/60 hover:bg-zinc-900"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold text-zinc-100">{l.label}</span>
        <span className="truncate text-xs text-zinc-500">{l.note ?? siteName(l.url!)}</span>
        {l.note && <span className="truncate text-xs text-zinc-600">{siteName(l.url!)}</span>}
      </span>
      <Svg className="size-5 shrink-0 text-zinc-500 transition-colors group-hover:text-amber-400">
        <path d="M7 17 17 7M9 7h8v8" />
      </Svg>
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow text-amber-500">Resenha CS2</p>
          <h1 className="text-3xl font-bold">Comunidade</h1>
          <p className="text-sm text-zinc-400">TeamSpeak, servidor e links da galera num lugar só. Toque para copiar ou abrir.</p>
        </div>
        {admin && (
          <Link href="/admin/comunidade" className="btn rounded-md border border-zinc-700 px-3 py-1.5 text-sm text-zinc-300 hover:border-amber-500/60">
            Editar
          </Link>
        )}
      </div>

      {links === null && (
        <p className="surface p-4 text-sm text-zinc-400">
          Esta página ainda está sendo preparada. {admin && "Falta aplicar a migração 0022 no Supabase."}
        </p>
      )}

      {links !== null && sections.length === 0 && (
        <p className="surface p-4 text-sm text-zinc-400">Nenhum link cadastrado ainda.</p>
      )}

      {sections.length > 1 && (
        <nav aria-label="Ir para" className="flex flex-wrap gap-2">
          {sections.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="btn min-h-9 rounded-full border border-zinc-800 bg-zinc-900/60 px-3 text-xs text-zinc-300 hover:border-amber-500/60 hover:text-amber-400"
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
          <section key={s.id} id={s.id} className="relative scroll-mt-28 overflow-hidden surface p-5 sm:p-6">
            <span aria-hidden className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-amber-500 to-transparent" />
            <header className="mb-5 flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
                {SECTION_ICONS[s.id]}
              </span>
              <div>
                <h2 className="font-display text-2xl leading-none font-bold tracking-wide text-cream uppercase">{s.title}</h2>
                <p className="mt-1 text-sm text-zinc-400">{s.subtitle}</p>
              </div>
            </header>

            {s.links.length === 0 && (
              <p className="text-sm text-zinc-500">
                Vazio. <Link href="/admin/comunidade" className="text-amber-400 underline">Adicionar itens</Link>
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
                  <h3 className="eyebrow mb-2 text-zinc-400">Salas com senha</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {passwords.map((l) => (
                      <PasswordItem key={l.id} l={l} />
                    ))}
                  </div>
                </div>
              )}
              {cards.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {cards.map((l) => (l.kind === "video" ? <VideoItem key={l.id} l={l} /> : <LinkItem key={l.id} l={l} />))}
                </div>
              )}
            </div>
          </section>
        );
      })}

      <p className="text-center text-xs text-zinc-600">
        Só quem está logado vê esta página. Não repasse as senhas fora da Resenha.
      </p>
    </div>
  );
}
